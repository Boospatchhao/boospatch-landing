# -*- coding: utf-8 -*-
"""주변 상권 연결과 요약 계산 (기획서 12-8) — 수집이 끝날 때마다 다시 돌린다

  python -m scripts.office.build_area

  1. 건물 ↔ 상권, 250m 격자, 행정동, 500m 안의 역 (건물 좌표로 미리 계산)
  2. 역별 요약: 최근 1개월 일평균, 평일·주말, 출퇴근 시간대, 12개월 추이
  3. 서울 전체 대비 백분위: 상권의 추정 매출·직장인구, 역의 일평균 승하차

상권 판정
  OpenAPI 는 상권 도형을 주지 않고 중심 좌표와 면적만 준다. 면적이 같은 원으로 보고,
  건물이 그 원 안이면 '속함'(in), 원에서 300m 안이면 '가까운 상권'(near), 그 밖이면 상권 자료 없음.
"""
from __future__ import annotations

import json
import math
import sys
from collections import defaultdict
from datetime import date

from ._area_db import cell_of, ensure, neighbors
from ._common import log, office_db, set_meta

sys.stdout.reconfigure(encoding="utf-8")
NEAR_TRADE_M = 300
STATION_RADIUS_M = 500
AM_HOURS, PM_HOURS = (7, 8, 9), (18, 19, 20)


def dist_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    return math.hypot((lat2 - lat1) * 111_000, (lng2 - lng1) * 111_000 * math.cos(math.radians(lat1)))


def _grid_days(con) -> dict[str, int]:
    from ._area_db import daytype
    periods = [r[0] for r in con.execute("SELECT period FROM area_ingest_log WHERE dataset='living_grid' ORDER BY period DESC LIMIT 28")]
    out = {"wd": 0, "we": 0}
    for p in periods:
        out[daytype(p)] += 1
    return out


def top_pct(values: dict[str, float]) -> dict[str, float]:
    """값이 큰 순서로 상위 몇 % 인지 (1등이면 100/n)"""
    order = sorted(values.items(), key=lambda kv: -kv[1])
    n = len(order)
    return {k: round((i + 1) / n * 100, 1) for i, (k, _) in enumerate(order)}


def main() -> None:
    con = office_db()
    ensure(con)

    # ── 1. 건물 연결 ──
    areas = con.execute("SELECT code, lat, lng, radius_m FROM trade_area").fetchall()
    stations = con.execute("SELECT name, lat, lng FROM subway_station").fetchall()
    dong_of_cell = dict(con.execute("SELECT cell, adong_code FROM grid_cell").fetchall())
    con.execute("DELETE FROM building_area_link")
    basis_n: dict[str, int] = defaultdict(int)
    for b in con.execute("SELECT id, lat, lng FROM building").fetchall():
        best = None
        for a in areas:
            if abs(a["lat"] - b["lat"]) > 0.02 or abs(a["lng"] - b["lng"]) > 0.025:
                continue
            gap = dist_m(b["lat"], b["lng"], a["lat"], a["lng"]) - (a["radius_m"] or 0)
            if best is None or gap < best[1]:
                best = (a["code"], gap)
        code = basis = None
        if best and best[1] <= 0:
            code, basis = best[0], "in"
        elif best and best[1] <= NEAR_TRADE_M:
            code, basis = best[0], "near"
        basis_n[basis or "none"] += 1
        cell = cell_of(b["lat"], b["lng"])
        cells = neighbors(cell)
        adong = dong_of_cell.get(cell) or next((dong_of_cell[c] for c in cells if c in dong_of_cell), None)
        near = sorted(((round(dist_m(b["lat"], b["lng"], s["lat"], s["lng"])), s["name"]) for s in stations
                       if abs(s["lat"] - b["lat"]) < 0.03 and abs(s["lng"] - b["lng"]) < 0.04))
        within = [x for x in near if x[0] <= STATION_RADIUS_M][:3]
        picked = within or near[:1]   # 500m 안에 역이 없으면 가장 가까운 역 하나
        con.execute("INSERT INTO building_area_link VALUES(?,?,?,?,?,?,?,?)",
                    (b["id"], code, basis, round(max(0, best[1])) if best and code else None, cell, json.dumps(cells), adong,
                     json.dumps([{"name": n, "dist": d} for d, n in picked], ensure_ascii=False)))
    log(f"건물 연결: 상권 안 {basis_n['in']:,} · 가까운 상권 {basis_n['near']:,} · 상권 없음 {basis_n['none']:,}")

    # ── 2. 역별 요약 ──
    con.execute("DELETE FROM subway_stat")
    days = [r[0] for r in con.execute("SELECT DISTINCT ymd FROM subway_daily ORDER BY ymd DESC LIMIT 30")]
    hourly_ym = (con.execute("SELECT MAX(ym) FROM subway_hourly").fetchone() or [None])[0]
    if days:
        lo, hi = days[-1], days[0]
        wd = {d for d in days if date(int(d[:4]), int(d[4:6]), int(d[6:])).weekday() < 5}
        per: dict[str, dict] = defaultdict(lambda: {"all": [], "wd": [], "we": []})
        for r in con.execute("SELECT name, ymd, ride + alight n FROM subway_daily WHERE ymd BETWEEN ? AND ?", (lo, hi)):
            per[r["name"]]["all"].append(r["n"])
            per[r["name"]]["wd" if r["ymd"] in wd else "we"].append(r["n"])
        monthly: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(list))
        for r in con.execute("SELECT name, substr(ymd,1,6) ym, ride + alight n FROM subway_daily"):
            monthly[r["name"]][r["ym"]].append(r["n"])
        hours: dict[str, dict[int, tuple[int, int]]] = defaultdict(dict)
        if hourly_ym:
            for r in con.execute("SELECT name, hour, ride, alight FROM subway_hourly WHERE ym=?", (hourly_ym,)):
                hours[r["name"]][r["hour"]] = (r["ride"], r["alight"])
        avg = lambda xs: sum(xs) / len(xs) if xs else None
        for name, p in per.items():
            # 달마다 20일 이상 받은 달만 추이에 쓴다 (덜 받은 달은 평균이 흔들린다)
            series = [{"ym": ym, "avg": round(avg(v))} for ym, v in sorted(monthly[name].items()) if len(v) >= 20][-12:]
            # 1년 전 같은 달이 있을 때만 증감을 낸다 (원본이 그만큼 과거를 주지 않으면 비워 둔다)
            yoy = None
            if series:
                last = series[-1]
                prev = next((x for x in series if x["ym"] == str(int(last["ym"]) - 100)), None)
                if prev and prev["avg"]:
                    yoy = round(last["avg"] / prev["avg"] - 1, 4)
            h = hours.get(name, {})
            s = lambda hs, k: sum(h[x][k] for x in hs if x in h) if h else None
            con.execute("INSERT INTO subway_stat VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                        (name, f"{lo}~{hi}", avg(p["all"]), avg(p["wd"]), avg(p["we"]),
                         s(AM_HOURS, 0), s(AM_HOURS, 1), s(PM_HOURS, 0), s(PM_HOURS, 1), hourly_ym,
                         json.dumps(series), yoy))
        log(f"역 요약: {len(per):,}개 역 · 일별 {lo}~{hi} · 시간대별 {hourly_ym}")

    # ── 3. 백분위 ──
    con.execute("DELETE FROM area_percentile")
    q = (con.execute("SELECT MAX(quarter) FROM trade_area_sales").fetchone() or [None])[0]
    if q:
        sales = {r[0]: r[1] / 3 for r in con.execute("SELECT code, SUM(amount) FROM trade_area_sales WHERE quarter=? GROUP BY code", (q,)) if r[1]}
        for k, p in top_pct(sales).items():
            con.execute("INSERT INTO area_percentile VALUES('trade',?,?,?,?,?)", (k, "sales", q, sales[k], p))
    pq = (con.execute("SELECT MAX(quarter) FROM trade_area_pop WHERE workers IS NOT NULL").fetchone() or [None])[0]
    if pq:
        workers = {r[0]: r[1] for r in con.execute("SELECT code, workers FROM trade_area_pop WHERE quarter=? AND workers IS NOT NULL", (pq,))}
        for k, p in top_pct(workers).items():
            con.execute("INSERT INTO area_percentile VALUES('trade',?,?,?,?,?)", (k, "workers", pq, workers[k], p))
        income = {r[0]: r[1] for r in con.execute("SELECT code, income FROM trade_area_pop WHERE quarter=? AND income IS NOT NULL", (pq,))}
        for k, p in top_pct(income).items():
            con.execute("INSERT INTO area_percentile VALUES('trade',?,?,?,?,?)", (k, "income", pq, income[k], p))
    ride = {r[0]: r[1] for r in con.execute("SELECT name, daily_avg FROM subway_stat WHERE daily_avg IS NOT NULL")}
    for k, p in top_pct(ride).items():
        con.execute("INSERT INTO area_percentile VALUES('station',?,?,?,?,?)", (k, "daily", days[0] if days else None, ride[k], p))

    grid_days = _grid_days(con)   # 최근 28일 중 격자 자료가 있는 날 (평일, 주말)
    set_meta(con, "area_built_at", date.today().isoformat())
    set_meta(con, "living_grid_days", grid_days)
    con.commit()
    n = con.execute("SELECT target, metric, COUNT(*) FROM area_percentile GROUP BY 1,2").fetchall()
    log("백분위:", ", ".join(f"{r[0]}.{r[1]} {r[2]:,}" for r in n), "· 격자 생활인구 수집 일수", grid_days)

    # ── 4. 유동인구 (12-13, 다음 작업 [2]): 상권 경계 → 서울 상업지 평균·격자 → 상권별 1ha당 인구와 배수 ──
    from . import build_living, build_trade_geo
    con.executescript(build_trade_geo.DDL)
    # 건물이 들어 있는 상권(building_trade)은 건물이 늘 때마다 다시 봐야 한다. 전에는 상권 도형을 처음 만들 때만 계산해서
    # 그 뒤에 들어온 건물은 "이 상권 건물만 보기"에서 빠졌다 (2026-12-09 발견). 약 10초라 매번 다시 만든다
    build_trade_geo.geometry(con)
    build_living.main()
    build_trade_geo.values(office_db())


if __name__ == "__main__":
    main()
