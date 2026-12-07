# -*- coding: utf-8 -*-
"""구·동 집계, 건물 핀용 값, 추정가 계산 → office.db

  python -m scripts.office.build_stats

기획서 4-3
  · 대지 평당가 = 거래금액 ÷ (대지면적㎡ ÷ 3.3058)
  · 동·구 평균 대지 평당가 = 최근 12개월 상업용 실거래의 대지 평당가 중앙값, 해제 제외
  · 추정가 = 토지(대지면적 × 주변 토지 평당가) + 건물(연면적 × 건축비 × 잔가율)
    표본이 모자라면 값을 만들지 않는다 (화면은 '계산 전')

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

    # ── 추정가 ──
    con.execute("DELETE FROM building_estimate")
    est_since = ym_minus(ESTIMATE_WINDOW_MONTHS, today)
    est_elig = elig.replace(f"deal_ym>={since}", f"deal_ym>={est_since}")
    # 주변 표본: 건물분을 뺀 토지 평당가. 필지를 찾은 거래는 좌표가 있어 거리로 고를 수 있다
    samples = []
    for r in con.execute(f"""SELECT d.building_id bid, d.gu_code gu, d.dong_code dong, d.land_use, d.amount, d.land_area, d.bld_area,
                                    d.build_year, d.deal_ym, b.lat, b.lng, b.land_price lp
                               FROM deal d LEFT JOIN building b ON b.id=d.building_id
                              WHERE {est_elig.replace('src=', 'd.src=').replace('bld_type', 'd.bld_type').replace('is_share', 'd.is_share').replace('cancelled', 'd.cancelled').replace('land_ppy IS', 'd.land_ppy IS').replace('deal_ym>=', 'd.deal_ym>=')}
                                AND d.land_area>0"""):
        bv = building_value(r["bld_area"], r["build_year"], r["deal_ym"] // 100)
        v = (r["amount"] - bv) / (r["land_area"] / M2_PER_PY)
        if v > 0:
            samples.append({"bid": r["bid"], "gu": r["gu"], "dong": r["dong"], "zg": zoning_group(r["land_use"]),
                            "lat": r["lat"], "lng": r["lng"], "v": v,
                            # 공시지가 대비 배율: (금액 − 건물분) ÷ 대지면적㎡ ÷ 개별공시지가
                            "ratio": (r["amount"] - bv) / r["land_area"] / r["lp"] if r["lp"] else None})

    def pick(b, key: str, same_zoning: bool) -> list[float] | None:
        """가까운 것부터: 반경 500m(3건 이상) → 같은 동(5건 이상) → 같은 구(10건 이상)"""
        zg = zoning_group(b["zoning"])
        oth = [x for x in samples if x["bid"] != b["id"] and x[key] is not None and (not same_zoning or x["zg"] == zg)]
        near = [x[key] for x in oth if x["lat"] is not None and dist_m(b["lat"], b["lng"], x["lat"], x["lng"]) <= NEAR_RADIUS_M]
        dong = [x[key] for x in oth if x["dong"] == b["dong_code"]]
        gu = [x[key] for x in oth if x["gu"] == b["gu_code"]]
        return near if len(near) >= 3 else dong if len(dong) >= MIN_ESTIMATE_SAMPLE else gu if len(gu) >= 10 else None

    def estimate(b) -> tuple[int, int, int, int] | None:
        """(추정가, 토지분, 건물분, 표본 수). 자기 거래는 표본에서 뺀다.

        토지분 = 이 필지의 개별공시지가 × 주변 거래의 '공시지가 대비 배율' 중앙값 × 대지면적.
        공시지가가 도로·용도지역·위치 차이를 이미 담고 있어서, 주변 평당가를 그대로 쓰는 것보다
        실거래와의 차이가 작다 (2026-12-07 서울 852건 검증: 중앙값 오차 24% → 19%, 낼 수 있는 건물 716 → 807곳).
        공시지가가 없는 필지는 용도지역이 같은 주변 거래의 토지 평당가를 쓴다.
        """
        if not b["land_area"]:
            return None
        if b["land_price"]:
            pool = pick(b, "ratio", False)
            unit = b["land_price"] * statistics.median(pool) if pool else None       # 원/㎡
        else:
            pool = pick(b, "v", True)
            unit = statistics.median(pool) / M2_PER_PY if pool else None
        if unit is None:
            return None
        land = int(round(unit * b["land_area"]))
        by = int(b["approved_date"][:4]) if b["approved_date"] else None
        bld = 0 if b["kind"] == "land" else building_value(b["total_area"], by, today.year)
        return land + bld, land, bld, len(pool)

    buildings = con.execute("SELECT * FROM building").fetchall()
    ests = {b["id"]: estimate(b) for b in buildings}
    # 오차: 최근 12개월에 거래된 건물의 |추정가 − 실거래가| ÷ 실거래가 의 중앙값
    errs = [abs(ests[b["id"]][0] - b["last_deal_amount"]) / b["last_deal_amount"]
            for b in buildings
            if ests[b["id"]] and b["last_deal_amount"] and (b["last_deal_ym"] or 0) >= since and b["kind"] != "other"]
    err = round(statistics.median(errs), 4) if len(errs) >= MIN_ESTIMATE_SAMPLE else None
    n_est = 0
    if err is not None:
        for b in buildings:
            e = ests[b["id"]]
            if not e:
                continue
            total, land, bld, n = e
            con.execute("INSERT INTO building_estimate VALUES(?,?,?,?,?,?,?,?,?)",
                        (b["id"], total, int(round(total * (1 - err))), int(round(total * (1 + err))),
                         land, bld, base, err, n))
            n_est += 1

    set_meta(con, "ingested_gu", ingested)
    set_meta(con, "base_date", base)
    set_meta(con, "window_since_ym", since)
    set_meta(con, "estimate_error_rate", err)
    set_meta(con, "estimate_error_sample", len(errs))
    con.commit()
    n_b = con.execute("SELECT COUNT(*) FROM building").fetchone()[0]
    log(f"기준일 {base} · 집계 기간 {since}~ · 수집한 구 {len(ingested)} · 건물 {n_b} · 추정가 {n_est} · 오차 {err} (표본 {len(errs)})")
    for r in con.execute("SELECT name, land_ppy, deal_n FROM area_stat WHERE level IN ('gu','seoul') AND deal_n>0"):
        log(f"  {r['name']}: 대지 평당가 {r['land_ppy']} · 표본 {r['deal_n']}")


if __name__ == "__main__":
    main()
