# -*- coding: utf-8 -*-
"""구·동 집계, 건물 핀용 값, 추정가 계산 → office.db

  python -m scripts.office.build_stats

기획서 4-3
  · 대지 평당가 = 거래금액 ÷ (대지면적㎡ ÷ 3.3058)
  · 동·구 평균 대지 평당가 = 최근 12개월 상업용 실거래의 대지 평당가 중앙값, 해제 제외
  · 추정가 = _estimate.py (2026-12-08 개정). 공시지가 대비 배율을 보정한 식 + 가까운 거래 + 같은 건물의 지난 거래
    표본이 모자라면 값을 만들지 않는다 (화면은 '계산 전'). 토지 + 건물 나눔의 건물분은 건축비 × 잔가율(추정가의 60% 까지)

추정가에서 기획서와 다르게 한 한 가지
  '주변 대지 평당가'를 거래금액 ÷ 대지면적 그대로 쓰면 건물 값이 토지 쪽에 한 번,
  건물 쪽에 또 한 번 들어간다. 그래서 주변 거래마다 같은 식의 건물분을 먼저 빼고
  남은 금액으로 토지 평당가를 구한다. (금액 − 건물분) ÷ 대지 평수.

집계에 쓰는 거래: 상업업무용 '일반'(건물 통매매), 지분 거래 아님, 해제 아님.
"""
from __future__ import annotations

import sqlite3
import statistics
import sys
from pathlib import Path
from datetime import date

import json

from . import _estimate as E
from ._common import M2_PER_PY, SEOUL_GU, log, office_db, raw_db, set_meta
from ._geo import dongs_of_gu, gu_centroids, ring_centroid

sys.stdout.reconfigure(encoding="utf-8")

WINDOW_MONTHS = 12
MIN_AREA_SAMPLE = 3        # 구·동 평당가를 보여주는 최소 표본
MIN_ESTIMATE_SAMPLE = 5    # 추정가를 내는 최소 주변 표본
ESTIMATE_WINDOW_MONTHS = 24  # 추정가 표본 기간 (12개월로는 반경 500m 표본이 모자란다)
NEAR_RADIUS_M = 500

# 건물분 가정 — docs/office-building/progress.md 의 확인 사항
BUILD_COST_PER_M2 = 850_000   # 원/㎡. 국세청 건물신축가격기준액 수준으로 둔 가정값
LIFE_YEARS = 40               # 철근콘크리트 건물 기준내용연수
RESIDUAL_FLOOR = 0.10         # 내용연수가 지나도 남기는 잔가율


def ym_minus(months: int, today: date | None = None) -> int:
    t = today or date.today()
    y, m = t.year, t.month - months
    while m <= 0:
        y, m = y - 1, m + 12
    return y * 100 + m


def residual_rate(build_year: int | None, at_year: int) -> float:
    if not build_year:
        return RESIDUAL_FLOOR
    age = max(0, at_year - build_year)
    return max(RESIDUAL_FLOOR, 1 - age / LIFE_YEARS)


def building_value(total_area: float | None, build_year: int | None, at_year: int) -> int:
    if not total_area:
        return 0
    return int(round(total_area * BUILD_COST_PER_M2 * residual_rate(build_year, at_year)))


def zoning_group(z: str | None) -> str:
    z = z or ""
    return "com" if "상업" in z else "semi" if "준주거" in z else "res" if "주거" in z else "ind" if "공업" in z else "etc"


def dist_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    import math
    dy = (lat2 - lat1) * 111_000
    dx = (lng2 - lng1) * 111_000 * math.cos(math.radians(lat1))
    return math.hypot(dx, dy)


def median_int(xs: list[float]) -> int | None:
    return int(round(statistics.median(xs))) if xs else None


def sync_user_surveys(con) -> int:
    """office_user.db rent_survey → office.db rent_survey (같은 id). 사용자 DB 가 없으면 건드리지 않는다"""
    user = Path(__file__).resolve().parents[2] / "data" / "office" / "office_user.db"
    if not user.exists():
        return 0
    u = sqlite3.connect(f"file:{user}?mode=ro", uri=True)
    try:
        rows = u.execute("""SELECT id, building_id, floor_band, area, deposit, rent, fee, rent_ppy, basis, survey_date, method, contract_ym
                            FROM rent_survey""").fetchall()
    except sqlite3.OperationalError:   # 아직 관리자 화면을 한 번도 열지 않아 표가 없다
        return 0
    finally:
        u.close()
    con.execute("DELETE FROM rent_survey")
    con.executemany("""INSERT INTO rent_survey(id, building_id, floor_band, area, deposit, rent, fee, rent_ppy, basis, survey_date, method, contract_ym)
                       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""", rows)
    log(f"현장조사 {len(rows)}건을 통계용으로 복사")
    return len(rows)


def main() -> None:
    con, raw = office_db(), raw_db()
    today = date.today()
    base = today.isoformat()
    since = ym_minus(WINDOW_MONTHS, today)
    elig = ("src='nrg' AND bld_type='일반' AND is_share=0 AND cancelled=0 AND land_ppy IS NOT NULL "
            f"AND deal_ym>={since}")

    # 구·동 행은 서울 25개 구 전부 만든다 — 아직 수집 전인 구도 경계는 있어야
    # 좌표가 서울 안인지, 어느 동인지 판정할 수 있다. 값은 NULL 로 남는다.
    ingested = [r[0] for r in con.execute("SELECT DISTINCT gu_code FROM deal ORDER BY 1")]
    gus = list(SEOUL_GU)
    gu_xy = gu_centroids(raw)
    cols = [r[1] for r in con.execute("PRAGMA table_info(area_stat)")]
    if "polygon" not in cols:
        con.execute("ALTER TABLE area_stat ADD COLUMN polygon TEXT")
    # 공공 통계 임대료·공실률(ingest_public_rent 가 채운다)은 지우지 않고 그대로 옮긴다 — 이 스크립트만 따로 돌려도 화면 값이 비지 않게
    keep_cols = [c for c in ("rent1f_public_ppy", "vacancy", "vacancy_quarter") if c in cols]
    kept = {r["code"]: tuple(r[c] for c in keep_cols) for r in con.execute(f"SELECT code, {', '.join(keep_cols)} FROM area_stat")} if keep_cols else {}
    con.execute("DELETE FROM area_stat")

    # ── 구·동 집계 ──
    all_ppy: list[float] = []
    for gu in gus:
        rows = con.execute(f"SELECT dong_code, land_ppy FROM deal WHERE gu_code=? AND {elig}", (gu,)).fetchall()
        gu_ppy = [r["land_ppy"] for r in rows]
        all_ppy += gu_ppy
        lat, lng = gu_xy.get(gu, (None, None))
        con.execute("INSERT INTO area_stat(code,level,name,gu_code,lat,lng,land_ppy,deal_n,base_date) VALUES(?,?,?,?,?,?,?,?,?)",
                    (gu, "gu", SEOUL_GU[gu], gu, lat, lng,
                     median_int(gu_ppy) if len(gu_ppy) >= MIN_AREA_SAMPLE else None, len(gu_ppy), base))
        for d in dongs_of_gu(raw, gu):
            ppy = [r["land_ppy"] for r in rows if r["dong_code"] == d["code"]]
            con.execute("INSERT INTO area_stat(code,level,name,gu_code,lat,lng,land_ppy,deal_n,polygon,base_date) VALUES(?,?,?,?,?,?,?,?,?,?)",
                        (d["code"], "dong", d["name"], gu, d["lat"], d["lng"],
                         median_int(ppy) if len(ppy) >= MIN_AREA_SAMPLE else None, len(ppy),
                         json.dumps(d["ring"]), base))
    con.execute("INSERT INTO area_stat(code,level,name,gu_code,land_ppy,deal_n,base_date) VALUES('11','seoul','서울','11',?,?,?)",
                (median_int(all_ppy) if len(all_ppy) >= MIN_AREA_SAMPLE else None, len(all_ppy), base))

    for code, vals in kept.items():
        if any(v is not None for v in vals):
            con.execute(f"UPDATE area_stat SET {', '.join(c + '=?' for c in keep_cols)} WHERE code=?", (*vals, code))
    # 현장조사 원본은 관리자 화면이 쓰는 office_user.db 의 rent_survey 다. 통계용으로 office.db 에 통째로 복사한다
    sync_user_surveys(con)
    # 임대 조사 집계 (현장조사가 들어오면 채워진다. 없으면 NULL — 0 이 아니다)
    for r in con.execute("""SELECT b.dong_code code, COUNT(DISTINCT s.building_id) n FROM rent_survey s
                            JOIN building b ON b.id=s.building_id
                            WHERE s.floor_band='1' AND s.basis='contract' GROUP BY 1""").fetchall():
        vals = [x[0] for x in con.execute(
            """SELECT s.rent_ppy FROM rent_survey s JOIN building b ON b.id=s.building_id
               WHERE b.dong_code=? AND s.floor_band='1' AND s.basis='contract' AND s.rent_ppy IS NOT NULL""",
            (r["code"],))]
        con.execute("UPDATE area_stat SET rent1f_ppy=?, survey_n=? WHERE code=?", (median_int(vals), r["n"], r["code"]))

    # ── 건물 핀용 값 ──
    con.execute("""UPDATE building SET last_deal_amount=NULL,last_deal_ym=NULL,last_deal_date=NULL,last_deal_ppy=NULL,
                   has_rent=EXISTS(SELECT 1 FROM rent_survey s WHERE s.building_id=building.id)""")
    for b in con.execute("SELECT id, land_area, polygon FROM building").fetchall():
        if b["polygon"]:   # 핀 위치는 언제나 필지 도형의 중심
            lat, lng = ring_centroid(json.loads(b["polygon"]))
            con.execute("UPDATE building SET lat=?, lng=? WHERE id=?", (round(lat, 7), round(lng, 7), b["id"]))
        d = con.execute("""SELECT amount, deal_ym, deal_date FROM deal WHERE building_id=? AND cancelled=0
                           ORDER BY deal_date DESC, id DESC LIMIT 1""", (b["id"],)).fetchone()
        if d:
            ppy = int(round(d["amount"] / (b["land_area"] / M2_PER_PY))) if b["land_area"] else None
            con.execute("UPDATE building SET last_deal_amount=?,last_deal_ym=?,last_deal_date=?,last_deal_ppy=? WHERE id=?",
                        (d["amount"], d["deal_ym"], d["deal_date"], ppy, b["id"]))

    # ── 추정가 (2026-12-08 개정: _estimate.py) ──
    # 공시지가 대비 배율을 거래 시점·용적·연식·층수·용도지역 등으로 보정한 식 + 가까운 거래의 차이.
    # 같은 건물이 최근 3년 안에 거래됐으면 그 금액에 그 뒤 시세 변화를 반영해 식의 값과 섞는다.
    # 오차는 묶음(건물 / 토지 / 작은 토지, 지난 거래를 아는지)마다 가려 놓고 맞혀 본 값을 쓴다
    con.execute("DELETE FROM building_estimate")
    ref = today.year * 100 + today.month
    rows = E.load_rows(con, ref)
    n_est, err, by_seg = 0, None, {}
    if len(rows) >= 300:
        model = E.Model(rows, ref)
        by_seg = E.backtest(rows, ref)["summary"]
        last_same, last_any = E.last_deals(rows)   # 지난 거래. 종류가 다른 신고도 쓸지는 E.CROSS_KIND_ANCHOR 플래그
        used = []
        # 가격은 실거래가 있는 건물에만 낸다 (2026-12-09 대표 지시). 대장만으로 넣은 건물은 추정가가 없다
        for b in con.execute("SELECT * FROM building b WHERE EXISTS (SELECT 1 FROM deal d WHERE d.building_id=b.id AND d.cancelled=0)").fetchall():
            if not (b["land_area"] and b["land_price"]):
                continue
            is_land = b["kind"] == "land"
            q = {"bid": b["id"], "gu": b["gu_code"], "kind": b["kind"], "land_area": b["land_area"],
                 "total_area": None if is_land else b["total_area"],
                 "year": int(b["approved_date"][:4]) if b["approved_date"] and not is_land else None,
                 "floors": b["floors_up"], "zoning": b["zoning"], "road_class": b["road_class"],
                 "lat": b["lat"], "lng": b["lng"], "land_price": b["land_price"], "ym": ref}
            prev = E.pick_prev(last_same, last_any, b["id"], b["kind"])
            total, n = model.predict(q)
            seg = E.segment(q)
            # 오차 묶음은 지난 거래의 종류를 따른다 (토지로 신고된 거래는 흩어짐이 더 크다)
            pseg = ("land" if prev["kind"] == "land" else "bld") + "_prev" if prev else None
            if prev and by_seg.get(pseg, (0, 0))[1] >= 30:
                total, seg, n = E.anchored(model, q, prev), pseg, n + 1
            if seg not in by_seg or by_seg[seg][1] < 30:
                continue
            e = round(by_seg[seg][0], 4)
            total = int(round(total))
            bld = 0 if is_land else min(building_value(b["total_area"], q["year"], today.year), int(total * 0.6))
            con.execute("INSERT INTO building_estimate VALUES(?,?,?,?,?,?,?,?,?)",
                        (b["id"], total, int(round(total * (1 - e))), int(round(total * (1 + e))),
                         total - bld, bld, base, e, n))
            used.append(e)
            n_est += 1
        err = round(statistics.median(used), 4) if used else None

    set_meta(con, "ingested_gu", ingested)
    set_meta(con, "base_date", base)
    set_meta(con, "window_since_ym", since)
    set_meta(con, "estimate_error_rate", err)
    set_meta(con, "estimate_error_sample", sum(v[1] for v in by_seg.values()))
    set_meta(con, "estimate_cross_anchor", E.CROSS_KIND_ANCHOR)
    set_meta(con, "estimate_error_by", {k: [round(v[0], 4), v[1]] for k, v in by_seg.items()})
    con.commit()
    n_b = con.execute("SELECT COUNT(*) FROM building").fetchone()[0]
    log(f"기준일 {base} · 집계 기간 {since}~ · 수집한 구 {len(ingested)} · 건물 {n_b} · 추정가 {n_est} · 오차(건물별 중앙값) {err}")
    log("  묶음별 오차: " + ", ".join(f"{k} {v[0] * 100:.1f}% ({v[1]}건)" for k, v in by_seg.items()))
    for r in con.execute("SELECT name, land_ppy, deal_n FROM area_stat WHERE level IN ('gu','seoul') AND deal_n>0"):
        log(f"  {r['name']}: 대지 평당가 {r['land_ppy']} · 표본 {r['deal_n']}")


if __name__ == "__main__":
    main()
