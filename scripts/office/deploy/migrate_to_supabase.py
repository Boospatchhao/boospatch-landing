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

from .._common import DATA, env_key, log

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
SKIP = {"building_rtree", "building_rtree_rowid", "building_rtree_node", "building_rtree_parent", "grid_geo", "trade_area_geom",
        "trade_area_cell", "area_ingest_log"}   # 다른 표로 합치거나(도형) 이름만 바뀐다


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


def growth(con: sqlite3.Connection) -> dict[str, float]:
    """1년에 늘어나는 양 (MB). 생활인구는 최근 9주만 두므로 늘지 않는다"""
    est = {}
    st = con.execute("SELECT COUNT(DISTINCT name) FROM subway_daily").fetchone()[0]
    est["subway_daily (역 × 365일)"] = st * 365 * (12 + 4 + 8 + ROW_OVERHEAD) * INDEX_FACTOR / 1e6
    est["subway_hourly (역 × 12달 × 24시)"] = st * 12 * 24 * (12 + 6 + 2 + 8 + ROW_OVERHEAD) * INDEX_FACTOR / 1e6
    per_q = con.execute("SELECT COUNT(*) FROM trade_area_store WHERE quarter=(SELECT MAX(quarter) FROM trade_area_store)").fetchone()[0]
    per_q_s = con.execute("SELECT COUNT(*) FROM trade_area_sales WHERE quarter=(SELECT MAX(quarter) FROM trade_area_sales)").fetchone()[0]
    est["trade_area_store·sales (4분기)"] = 4 * (per_q * (40 + ROW_OVERHEAD) + per_q_s * (180 + ROW_OVERHEAD)) * INDEX_FACTOR / 1e6
    deals = con.execute("SELECT COUNT(*) FROM deal WHERE deal_ym >= (SELECT MAX(deal_ym) - 100 FROM deal)").fetchone()[0]
    est["deal (최근 1년 신고 수)"] = deals * (110 + ROW_OVERHEAD) * INDEX_FACTOR / 1e6
    return est


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--plan", action="store_true")
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    con = sqlite3.connect(f"file:{(DATA / 'office.db').as_posix()}?mode=ro", uri=True)
    rows = plan(con)
    total = sum(r[3] for r in rows)
    log("표별 (SQLite 행 → Postgres 행, 예상 MB, 인덱스 포함)")
    for t, n, pg_n, mb in sorted(rows, key=lambda r: -r[3]):
        if mb >= 0.05:
            log(f"  {t:22s} {n:>10,} → {pg_n:>9,}  {mb:7.1f}MB")
    log(f"합계 약 {total:.0f}MB (생활인구를 시각마다 한 행으로 옮기면 living_grid_w 만 약 "
        f"{con.execute('SELECT COUNT(*) FROM living_grid_w').fetchone()[0] * (60 + ROW_OVERHEAD) * INDEX_FACTOR / 1e6:.0f}MB)")
    g = growth(con)
    log("1년에 늘어나는 양: " + ", ".join(f"{k} {v:.1f}MB" for k, v in g.items()) + f" · 합계 약 {sum(g.values()):.0f}MB/년")
    if not a.apply:
        return
    url = env_key("SUPABASE_DB_URL")   # 없으면 여기서 멈춘다 (대표에게 요청)
    try:
        import psycopg  # noqa: F401
    except ImportError:
        raise SystemExit("psycopg 가 필요해요: pip install 'psycopg[binary]'")
    raise SystemExit("옮기기(--apply)는 대표 확인 뒤에 켠다. 지금은 계획 단계예요")


if __name__ == "__main__":
    main()
