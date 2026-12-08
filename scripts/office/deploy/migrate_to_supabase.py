# -*- coding: utf-8 -*-
"""SQLite(office.db, office_user.db) → Supabase Postgres + PostGIS 옮기기 (다음 작업 [4], 계획 단계)

  python -m scripts.office.deploy.migrate_to_supabase --plan        # 키 없이: 표별 행 수와 Postgres 예상 용량만
  python -m scripts.office.deploy.migrate_to_supabase --apply       # SUPABASE_DB_URL 이 있어야 함 (아직 쓰지 않음)

  · 스키마는 docs/office-building/deploy/schema.sql (먼저 적용)
  · 생활인구는 시각 24개를 배열 한 행으로 바꿔 옮긴다 (living_grid_w, living_dong_w, living_cell, living_ref, trade_living)
  · 좌표는 PostGIS geometry 로 (building.pt/parcel, grid_cell.sq, trade_area.boundary/label, area_stat.center/boundary ...)
  · 사진 파일은 Supabase Storage 버킷 office-photos 로 (원본·160·840 세 파일), 표에는 경로만
  · 키 값은 출력하지 않는다. 연결 문자열은 환경변수 SUPABASE_DB_URL, Storage 는 SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from collections import defaultdict

from .._common import DATA, log

sys.stdout.reconfigure(encoding="utf-8")

# Postgres 한 행의 대략적인 바이트 (행 머리 24 + 열 데이터 + 정렬). 인덱스는 PK 와 GIST 를 더해 1.4배로 본다
ROW_OVERHEAD = 28
INDEX_FACTOR = 1.4
ARRAY24 = 24 + 24 * 4   # real[24]

# 시각별 행 → 배열 한 행으로 바꾸는 표: (SQLite 표, 묶는 열, 그 결과 한 행의 바이트)
PIVOT = {
    "living_grid_w": (("cell", "week"), 12 + 8 + 2 * ARRAY24 + 4),
    "living_dong_w": (("adong_code", "week"), 10 + 8 + 2 * ARRAY24 + 4 + 120),
    "living_cell": (("cell",), 12 + 4 * ARRAY24),
    "living_ref": (("scope", "daytype"), 20 + ARRAY24 * 2 + 400),
    "trade_living": (("code", "daytype"), 10 + 3 * ARRAY24),
}
SKIP = {"building_rtree", "building_rtree_rowid", "building_rtree_node", "building_rtree_parent"}   # PostGIS GIST 인덱스가 대신한다
# 도형 표는 다른 표의 geometry 열로 합쳐진다 (grid_geo → grid_cell.sq, trade_area_geom → trade_area.boundary). 용량은 그대로 센다
FREE_DB_MB = 500        # Supabase 무료 요금제 DB 한도 (프로젝트당, 2026-12-08 공식 요금 안내 기준)
FREE_STORAGE_MB = 1000  # 파일 저장소 한도
SAFE_SHARE = 0.8        # 한도의 80% 를 넘으면 옮기지 않고 먼저 알린다


def plan(con: sqlite3.Connection) -> list[tuple[str, int, int, float]]:
    """(표, SQLite 행 수, Postgres 행 수, 예상 MB)"""
    out = []
    for (t,) in con.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite%' ORDER BY name"):
        if t in SKIP:
            continue
        cols = [r[1] for r in con.execute(f'PRAGMA table_info("{t}")')]
        n = con.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0]
        if t in PIVOT:
            keys, row_bytes = PIVOT[t]
            pg_n = con.execute(f'SELECT COUNT(*) FROM (SELECT DISTINCT {", ".join(keys)} FROM "{t}")').fetchone()[0]
            size = pg_n * (row_bytes + ROW_OVERHEAD)
        else:
            data = con.execute(f'SELECT COALESCE(SUM({"+".join(f"COALESCE(LENGTH(\"{c}\"),0)" for c in cols)}),0) FROM "{t}"').fetchone()[0]
            pg_n = n
            size = data + n * ROW_OVERHEAD
        out.append((t, n, pg_n, size * INDEX_FACTOR / 1e6))
    return out


def growth(con: sqlite3.Connection) -> list[tuple[str, str, float]]:
    """(표, 언제 늘어나는지, 1년에 늘어나는 MB). 생활인구는 최근 주만 두고 갈아 끼워서 늘지 않는다"""
    est = []
    st = con.execute("SELECT COUNT(DISTINCT name) FROM subway_daily").fetchone()[0]
    est.append(("subway_daily", f"매일 {st}행 (역마다 하루 한 행)", st * 365 * (12 + 4 + 8 + ROW_OVERHEAD) * INDEX_FACTOR / 1e6))
    est.append(("subway_hourly", "매달 (역 × 24시)", st * 12 * 24 * (12 + 6 + 2 + 8 + ROW_OVERHEAD) * INDEX_FACTOR / 1e6))
    per_q = con.execute("SELECT COUNT(*) FROM trade_area_store WHERE quarter=(SELECT MAX(quarter) FROM trade_area_store)").fetchone()[0]
    per_q_s = con.execute("SELECT COUNT(*) FROM trade_area_sales WHERE quarter=(SELECT MAX(quarter) FROM trade_area_sales)").fetchone()[0]
    est.append(("trade_area_store", f"분기마다 {per_q:,}행", 4 * per_q * (40 + ROW_OVERHEAD) * INDEX_FACTOR / 1e6))
    est.append(("trade_area_sales", f"분기마다 {per_q_s:,}행", 4 * per_q_s * (180 + ROW_OVERHEAD) * INDEX_FACTOR / 1e6))
    deals = con.execute("SELECT COUNT(*) FROM deal WHERE deal_ym >= (SELECT MAX(deal_ym) - 100 FROM deal)").fetchone()[0]
    est.append(("deal", f"매일 약 {deals / 365:.0f}행 (최근 1년 {deals:,}건)", deals * (110 + ROW_OVERHEAD) * INDEX_FACTOR / 1e6))
    est.append(("building 등", "새 거래의 건물이 처음 나올 때", deals * 0.1 * (700 + ROW_OVERHEAD) * INDEX_FACTOR / 1e6))
    return est


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--plan", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--md", help="표를 마크다운 파일로 저장")
    a = ap.parse_args()
    con = sqlite3.connect(f"file:{(DATA / 'office.db').as_posix()}?mode=ro", uri=True)
    rows = plan(con)
    total = sum(r[3] for r in rows)
    out = ["| 표 | SQLite 행 | Postgres 행 | 예상 용량 (인덱스 포함) |", "|---|---:|---:|---:|"]
    for t, n, pg_n, mb in sorted(rows, key=lambda r: -r[3]):
        out.append(f"| {t} | {n:,} | {pg_n:,} | {mb:.1f}MB |")
    out.append(f"| **합계** | | | **{total:.0f}MB** |")
    g = growth(con)
    year = sum(v for _, _, v in g)
    out += ["", "| 늘어나는 표 | 언제 | 1년에 |", "|---|---|---:|"]
    out += [f"| {t} | {when} | {mb:.1f}MB |" for t, when, mb in g]
    out.append(f"| **합계** | 하루 평균 약 {year / 365 * 1000:.0f}KB | **{year:.0f}MB** |")
    limit = FREE_DB_MB * SAFE_SHARE
    years = (limit - total) / year if year else 99
    ok = total <= limit
    out += ["", f"무료 한도 {FREE_DB_MB}MB 의 {SAFE_SHARE:.0%}({limit:.0f}MB) 기준: 지금 {total:.0f}MB({total / FREE_DB_MB:.0%}) → "
            + (f"들어가요. 지금 속도로 약 {years:.1f}년 뒤 {limit:.0f}MB 에 닿아요" if ok else "넘어요. 옮기지 않아요")]
    log("\n".join(out))
    if a.md:
        open(a.md, "w", encoding="utf-8").write("\n".join(out) + "\n")
    if a.apply and not ok:
        raise SystemExit("예상 용량이 무료 한도의 80% 를 넘어 옮기지 않아요. 먼저 대표에게 알려요")
    if not a.apply:
        return
    from . import _config
    url = _config.db_url()   # 없으면 여기서 멈춘다 (대표가 서버 .env 에 직접 넣는다). 스키마 이름도 _config 에서만 읽는다
    try:
        import psycopg  # noqa: F401
    except ImportError:
        raise SystemExit("psycopg 가 필요해요: pip install 'psycopg[binary]'")
    raise SystemExit("옮기기(--apply)는 대표 확인 뒤에 켠다. 지금은 계획 단계예요")


if __name__ == "__main__":
    main()
