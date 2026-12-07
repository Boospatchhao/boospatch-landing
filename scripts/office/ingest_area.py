# -*- coding: utf-8 -*-
"""주변 상권 공공 데이터 수집 (기획서 12-8) — 서울 열린데이터광장 OpenAPI

  python -m scripts.office.ingest_area                 # 전부 (이미 받은 기간은 건너뛴다)
  python -m scripts.office.ingest_area --only subway   # trade | living | subway

받는 것
  · 상권분석서비스: 영역, 점포, 추정매출, 길단위인구, 직장인구, 소득소비, 상권변화지표 — 최근 4개 분기
    (추정매출은 전년 같은 분기와 견주려고 5개 분기)
  · 서울 생활인구(250m): 격자는 OpenAPI 가 하루 치만 줘서 매일 받아 쌓고, 행정동은 최근 2개월을 받는다
  · 지하철 승하차: 일별 최근 12개월, 시간대별 최근 13개월, 역 좌표
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from datetime import date, timedelta

from ._area_db import cell_xy, ensure, from_5181, logged, seoul_rows, station_key, write_log
from ._common import log, office_db

sys.stdout.reconfigure(encoding="utf-8")
Q_COUNT = 4
LIVING_DAYS = 35
SUBWAY_MONTHS = 12


def i(v) -> int:
    try:
        return int(round(float(v)))
    except (TypeError, ValueError):
        return 0


def quarters_available(n: int) -> list[str]:
    """새 분기가 올라왔는지 확인하면서 최근 n개 분기를 찾는다 (분기가 끝나고 두 달쯤 뒤에 올라온다)"""
    t = date.today()
    y, q = t.year, (t.month - 1) // 3 + 1
    out: list[str] = []
    for _ in range(12):
        code = f"{y}{q}"
        if any(True for _ in seoul_rows("VwsmTrdarIxQq", code, end=1)):
            out.append(code)
            if len(out) == n:
                break
        q -= 1
        if q == 0:
            y, q = y - 1, 4
    return out


# ── 상권분석서비스 ─────────────────────────────────────────────────────
def ingest_trade(con) -> None:
    log("[상권분석서비스]")
    quarters = quarters_available(Q_COUNT + 1)
    if not quarters:
        raise RuntimeError("상권 분기를 찾지 못했어요")
    main, sales_q = quarters[:Q_COUNT], quarters
    log(f"  분기: {', '.join(main)} (추정매출은 {sales_q[-1]} 까지)")

    if not logged(con, "trade_area", main[0]):
        n = total = 0
        for rows, total in seoul_rows("TbgisTrdarRelm"):
            for r in rows:
                lat, lng = from_5181(float(r["XCNTS_VALUE"]), float(r["YDNTS_VALUE"]))
                area = float(r.get("RELM_AR") or 0)
                con.execute("INSERT OR REPLACE INTO trade_area VALUES(?,?,?,?,?,?,?,?,?,?)",
                            (r["TRDAR_CD"], r["TRDAR_CD_NM"], r["TRDAR_SE_CD_NM"], round(lat, 6), round(lng, 6), area,
                             round((area / 3.14159265) ** 0.5, 1) if area else None, r.get("SIGNGU_CD"), r.get("ADSTRD_CD"), r.get("ADSTRD_CD_NM")))
                n += 1
        write_log(con, "trade_area", main[0], n, total)

    for q in main:
        if not logged(con, "store", q):
            con.execute("DELETE FROM trade_area_store WHERE quarter=?", (q,))
            n = total = 0
            for rows, total in seoul_rows("VwsmTrdarStorQq", q):
                con.executemany("INSERT OR REPLACE INTO trade_area_store VALUES(?,?,?,?,?,?,?)",
                                [(r["TRDAR_CD"], q, r["SVC_INDUTY_CD"], r["SVC_INDUTY_CD_NM"], i(r["STOR_CO"]), i(r["OPBIZ_STOR_CO"]), i(r["CLSBIZ_STOR_CO"]))
                                 for r in rows])
                n += len(rows)
            write_log(con, "store", q, n, total)

    for q in sales_q:
        if not logged(con, "sales", q):
            con.execute("DELETE FROM trade_area_sales WHERE quarter=?", (q,))
            n = total = 0
            for rows, total in seoul_rows("VwsmTrdarSelngQq", q):
                con.executemany(
                    "INSERT OR REPLACE INTO trade_area_sales VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    [(r["TRDAR_CD"], q, r["SVC_INDUTY_CD"], r["SVC_INDUTY_CD_NM"], i(r["THSMON_SELNG_AMT"]), i(r["THSMON_SELNG_CO"]),
                      i(r["MDWK_SELNG_AMT"]), i(r["WKEND_SELNG_AMT"]),
                      i(r["TMZON_00_06_SELNG_AMT"]), i(r["TMZON_06_11_SELNG_AMT"]), i(r["TMZON_11_14_SELNG_AMT"]),
                      i(r["TMZON_14_17_SELNG_AMT"]), i(r["TMZON_17_21_SELNG_AMT"]), i(r["TMZON_21_24_SELNG_AMT"]),
                      i(r["ML_SELNG_AMT"]), i(r["FML_SELNG_AMT"]), i(r["AGRDE_10_SELNG_AMT"]), i(r["AGRDE_20_SELNG_AMT"]),
                      i(r["AGRDE_30_SELNG_AMT"]), i(r["AGRDE_40_SELNG_AMT"]), i(r["AGRDE_50_SELNG_AMT"]), i(r["AGRDE_60_ABOVE_SELNG_AMT"]))
                     for r in rows])
                n += len(rows)
            write_log(con, "sales", q, n, total)

    def upsert_pop(code: str, q: str, **cols) -> None:
        con.execute("INSERT OR IGNORE INTO trade_area_pop(code, quarter) VALUES(?,?)", (code, q))
        sets = ", ".join(f"{k}=?" for k in cols)
        con.execute(f"UPDATE trade_area_pop SET {sets} WHERE code=? AND quarter=?", (*cols.values(), code, q))

    for q in main:
        if not logged(con, "flpop", q):
            n = total = 0
            for rows, total in seoul_rows("VwsmTrdarFlpopQq", q):
                for r in rows:
                    detail = {k[:-9].lower(): i(v) for k, v in r.items() if k.endswith("_FLPOP_CO") and k != "TOT_FLPOP_CO"}
                    upsert_pop(r["TRDAR_CD"], q, flpop=i(r["TOT_FLPOP_CO"]), flpop_json=json.dumps(detail))
                n += len(rows)
            write_log(con, "flpop", q, n, total)
        if not logged(con, "change_ix", q):
            n = total = 0
            for rows, total in seoul_rows("VwsmTrdarIxQq", q):
                for r in rows:
                    upsert_pop(r["TRDAR_CD"], q, change_ix=r.get("TRDAR_CHNGE_IX"), change_name=r.get("TRDAR_CHNGE_IX_NM"))
                n += len(rows)
            write_log(con, "change_ix", q, n, total)

    # 직장인구는 분기 조건이 듣지 않는다. 전부 읽고 최근 분기만 넣는다
    if not logged(con, "workers", main[0]):
        latest: dict[str, tuple[str, dict]] = {}
        seen = total = 0
        for rows, total in seoul_rows("VwsmTrdarWrcPopltnQq"):
            for r in rows:
                cur = latest.get(r["TRDAR_CD"])
                if not cur or r["STDR_YYQU_CD"] > cur[0]:
                    latest[r["TRDAR_CD"]] = (r["STDR_YYQU_CD"], r)
            seen += len(rows)
        wq = max((v[0] for v in latest.values()), default=main[0])
        for code, (q, r) in latest.items():
            detail = {k[:-14].lower(): i(v) for k, v in r.items() if k.endswith("_WRC_POPLTN_CO") and k[:3] in ("ML_", "FML", "AGR")}
            upsert_pop(code, main[0], workers=i(r["TOT_WRC_POPLTN_CO"]), workers_json=json.dumps({"quarter": q, **detail}))
        write_log(con, "workers", main[0], seen, total)
        log(f"    직장인구 기준 분기 {wq}, 상권 {len(latest):,}곳")

    # 소득소비: 원본에 월평균 소득 항목이 있을 때만 넣는다 (2026-12 현재 지출 항목만 온다)
    if not logged(con, "income", main[0]):
        n = total = with_income = 0
        for rows, total in seoul_rows("trdarNcmCnsmp", main[0]):
            for r in rows:
                if r.get("MT_AVRG_INCOME_AMT"):
                    upsert_pop(r["TRDAR_CD"], main[0], income=i(r["MT_AVRG_INCOME_AMT"]))
                    with_income += 1
            n += len(rows)
        write_log(con, "income", main[0], n, total)
        if not with_income:
            log("    ! 소득 항목(MT_AVRG_INCOME_AMT)이 원본에 없어요. 소득 조건은 '자료 없음'으로 남아요")
    con.commit()


# ── 서울 생활인구(250m) ────────────────────────────────────────────────
AGE_GROUPS = {"u20": ("00", "10", "15"), "a20": ("20", "25"), "a30": ("30", "35"), "a40": ("40", "45"),
              "a50": ("50", "55"), "a60": ("60", "65", "70")}


def f(v) -> float:
    try:
        return float(v)
    except (TypeError, ValueError):   # '*' = 3명 이하라 가려진 값
        return 0.0


def daytype(ymd: str) -> str:
    return "we" if date(int(ymd[:4]), int(ymd[4:6]), int(ymd[6:])).weekday() >= 5 else "wd"


def ingest_living(con) -> None:
    log("[서울 생활인구(250m)]")
    # 1) 격자: OpenAPI 는 4일 전 하루 치만 준다. 그날을 아직 안 받았으면 받는다
    first = next(iter(seoul_rows("Se250MSpopLocalResd", end=1)), None)
    if first:
        ymd = first[0][0]["YMD"]
        if not logged(con, "living_grid", ymd):
            agg: dict[tuple[str, int], float] = defaultdict(float)
            cells: dict[str, str] = {}
            n = total = 0
            for rows, total in seoul_rows("Se250MSpopLocalResd"):
                for r in rows:
                    if r["YMD"] != ymd:
                        continue
                    agg[(r["CELL_ID"], int(r["TT"]))] += f(r["SPOP"])
                    cells[r["CELL_ID"]] = (r.get("H_DNG_CD") or "").strip()
                n += len(rows)
            dt = daytype(ymd)
            for (cell, hour), pop in agg.items():
                con.execute("""INSERT INTO living_pop_grid VALUES(?,?,?,?,1)
                               ON CONFLICT(cell, daytype, hour) DO UPDATE SET pop_sum=pop_sum+excluded.pop_sum, days=days+1""",
                            (cell, dt, hour, pop))
            for cell, dong in cells.items():
                x, y = cell_xy(cell)
                con.execute("INSERT OR REPLACE INTO grid_cell VALUES(?,?,?,?)", (cell, dong, x, y))
            write_log(con, "living_grid", ymd, n, total)

    # 2) 행정동: 최근 2개월을 준다. 아직 안 받은 날만 받는다
    today = date.today()
    for back in range(4, 4 + LIVING_DAYS):
        ymd = (today - timedelta(days=back)).strftime("%Y%m%d")
        if logged(con, "living_dong", ymd):
            continue
        dt = daytype(ymd)
        n = total = 0
        for rows, total in seoul_rows("Spop250mLocalResdDong", ymd):
            for r in rows:
                ages = {g: sum(f(r.get(s + a)) for s in "MF" for a in codes) for g, codes in AGE_GROUPS.items()}
                key = ((r.get("H_DNG_CD") or "").strip(), dt, int(r["TT"]))
                cur = con.execute("SELECT ages_json FROM living_pop_dong WHERE adong_code=? AND daytype=? AND hour=?", key).fetchone()
                if cur:
                    old = json.loads(cur[0])
                    merged = {g: old.get(g, 0) + v for g, v in ages.items()}
                    con.execute("""UPDATE living_pop_dong SET pop_sum=pop_sum+?, days=days+1, ages_json=?
                                   WHERE adong_code=? AND daytype=? AND hour=?""", (f(r["SPOP"]), json.dumps(merged), *key))
                else:
                    con.execute("INSERT INTO living_pop_dong VALUES(?,?,?,?,1,?)", (*key, f(r["SPOP"]), json.dumps(ages)))
            n += len(rows)
        if n:
            write_log(con, "living_dong", ymd, n, total)
    con.commit()


# ── 지하철 ─────────────────────────────────────────────────────────────
def ingest_subway(con) -> None:
    log("[지하철 승하차]")
    today = date.today()
    q = f"{today.year}{(today.month - 1) // 3 + 1}"
    if not logged(con, "subway_station", q):
        by: dict[str, dict] = {}
        n = total = 0
        for rows, total in seoul_rows("subwayStationMaster"):
            for r in rows:
                try:
                    lat, lng = float(r["LAT"]), float(r["LOT"])
                except (TypeError, ValueError):
                    continue
                s = by.setdefault(station_key(r["BLDN_NM"]), {"lines": [], "lat": [], "lng": []})
                if r["ROUTE"] not in s["lines"]:
                    s["lines"].append(r["ROUTE"])
                s["lat"].append(lat)
                s["lng"].append(lng)
            n += len(rows)
        con.execute("DELETE FROM subway_station")
        for name, s in by.items():
            con.execute("INSERT INTO subway_station VALUES(?,?,?,?)",
                        (name, json.dumps(s["lines"], ensure_ascii=False), sum(s["lat"]) / len(s["lat"]), sum(s["lng"]) / len(s["lng"])))
        write_log(con, "subway_station", q, n, total)

    # 일별: 환승역은 호선을 합친다
    for back in range(4, 4 + SUBWAY_MONTHS * 31):
        ymd = (today - timedelta(days=back)).strftime("%Y%m%d")
        if logged(con, "subway_daily", ymd):
            continue
        agg: dict[str, list[int]] = defaultdict(lambda: [0, 0])
        n = total = 0
        for rows, total in seoul_rows("CardSubwayStatsNew", ymd):
            for r in rows:
                a = agg[station_key(r["SBWY_STNS_NM"])]
                a[0] += i(r["GTON_TNOPE"])
                a[1] += i(r["GTOFF_TNOPE"])
            n += len(rows)
        if n:
            con.executemany("INSERT OR REPLACE INTO subway_daily VALUES(?,?,?,?)", [(k, ymd, v[0], v[1]) for k, v in agg.items()])
            write_log(con, "subway_daily", ymd, n, total)
        elif back > 30:
            # 원본이 주지 않는 오래된 날은 '없음'으로 적어 두고 다시 묻지 않는다
            con.execute("INSERT OR REPLACE INTO area_ingest_log VALUES('subway_daily',?,0,0,?)", (ymd, date.today().isoformat()))
            con.commit()

    # 시간대별: 월 합계
    y, m = today.year, today.month
    for _ in range(SUBWAY_MONTHS + 2):
        m -= 1
        if m == 0:
            y, m = y - 1, 12
        ym = f"{y}{m:02d}"
        if logged(con, "subway_hourly", ym):
            continue
        agg2: dict[tuple[str, int], list[int]] = defaultdict(lambda: [0, 0])
        n = total = 0
        for rows, total in seoul_rows("CardSubwayTime", ym):
            for r in rows:
                name = station_key(r["STTN"])
                for h in range(24):
                    a = agg2[(name, h)]
                    a[0] += i(r.get(f"HR_{h}_GET_ON_NOPE"))
                    a[1] += i(r.get(f"HR_{h}_GET_OFF_NOPE"))
            n += len(rows)
        if n:
            con.executemany("INSERT OR REPLACE INTO subway_hourly VALUES(?,?,?,?,?)", [(k[0], ym, k[1], v[0], v[1]) for k, v in agg2.items()])
            write_log(con, "subway_hourly", ym, n, total)
    con.commit()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=["trade", "living", "subway"])
    a = ap.parse_args()
    con = office_db()
    ensure(con)
    failed = []
    for name, fn in (("trade", ingest_trade), ("living", ingest_living), ("subway", ingest_subway)):
        if a.only and a.only != name:
            continue
        try:
            fn(con)
        except Exception as e:  # 한 묶음이 실패해도 나머지는 받는다. 실패한 기간은 다음 실행에 이어서 받는다
            con.commit()
            failed.append(name)
            log(f"  ! {name} 중단: {e}")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
