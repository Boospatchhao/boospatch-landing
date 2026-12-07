# -*- coding: utf-8 -*-
"""유동인구 비교 기준 (기획서 12-13) — build_area 끝에서 부른다

  python -m scripts.office.build_living

  1. 서울 상업지 격자: 상업지역(VWorld 용도지역 LT_C_UQ111) 또는 상권 영역과 겹치는 250m 격자.
     상권은 OpenAPI 가 도형을 주지 않아 면적이 같은 원으로 본다 (build_area 와 같은 판정).
     산, 강, 주거만 있는 격자는 여기에 들지 않는다.
  2. 격자마다 최근 4주의 하루 평균 인구 (평일·주말 × 24시간), 그리고 자기 + 맞닿은 8칸(9칸) 합.
  3. 비교 평균 (모두 시각별):
       seoul1         서울 상업지 격자 1칸 평균 (지도 레이어 배수)
       seoul9         서울 상업지 격자의 9칸 합 평균 (건물 상세 '같은 넓이')
       gu9:<구코드>    그 구의 상업지 격자 9칸 합 평균
       dong9:<행정동>  그 행정동 격자 9칸 합 평균
     seoul1, seoul9 은 백분위 계산용으로 0~100% 분위값 101개를 같이 둔다.
  4. 상권 중심 격자: 건물 상세의 '가까운 상권' 비교에 쓴다.
"""
from __future__ import annotations

import json
import sys
from bisect import bisect_left
from collections import defaultdict

from ._area_db import CELL_M, cell_at, cell_of, cell_xy, tm_inverse, to_5179
from ._common import log, office_db, raw_db, set_meta
from ._geo import vworld_data

sys.stdout.reconfigure(encoding="utf-8")

DDL = """
CREATE TABLE IF NOT EXISTS grid_geo(cell TEXT PRIMARY KEY, s REAL, w REAL, n REAL, e REAL, poly TEXT);
CREATE INDEX IF NOT EXISTS grid_geo_lat ON grid_geo(s, n);
CREATE TABLE IF NOT EXISTS commercial_cell(cell TEXT PRIMARY KEY, src TEXT NOT NULL);   -- zone | trade | both
CREATE TABLE IF NOT EXISTS living_cell(
  cell TEXT NOT NULL, daytype TEXT NOT NULL, hour INTEGER NOT NULL, pop REAL NOT NULL, pop9 REAL,
  PRIMARY KEY(cell, daytype, hour));
CREATE TABLE IF NOT EXISTS living_ref(
  scope TEXT NOT NULL, daytype TEXT NOT NULL, hour INTEGER NOT NULL, avg REAL NOT NULL, n INTEGER NOT NULL, q_json TEXT,
  PRIMARY KEY(scope, daytype, hour));
CREATE TABLE IF NOT EXISTS trade_area_cell(code TEXT PRIMARY KEY, cell TEXT NOT NULL);
"""
SEOUL_BOX = "BOX(126.76,37.41,127.19,37.72)"
WEEKS = 4


def from_5179(x: float, y: float) -> tuple[float, float]:
    return tm_inverse(x, y, 38.0, 127.5, 0.9996, 1_000_000.0, 2_000_000.0)


def _in_ring(x: float, y: float, ring: list[tuple[float, float]]) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def zone_cells(raw) -> tuple[set[str], int]:
    """상업지역 도형과 겹치는 격자. VWorld 가 막히면 빈 집합 (상권만으로 판정)"""
    feats, err = vworld_data(raw, "LT_C_UQ111", "uname:like:상업", geometry=True, cache_key="uq111:seoul:상업",
                             max_age_days=90, geom_filter=SEOUL_BOX)
    if err:
        log(f"  상업지역 도형을 받지 못했어요 ({err}). 상권 영역만으로 판정해요")
        return set(), 0
    out: set[str] = set()
    n = 0
    for f in feats:
        if (f.get("properties") or {}).get("sido_name") != "서울특별시":
            continue
        g = f.get("geometry") or {}
        polys = [g["coordinates"]] if g.get("type") == "Polygon" else (g.get("coordinates") or [])
        for poly in polys:
            if not poly or len(poly[0]) < 4:
                continue
            n += 1
            ring = [to_5179(p[1], p[0]) for p in poly[0]]
            xs, ys = [p[0] for p in ring], [p[1] for p in ring]
            x0, x1 = int(min(xs) // CELL_M) * CELL_M, int(max(xs) // CELL_M) * CELL_M
            y0, y1 = int(min(ys) // CELL_M) * CELL_M, int(max(ys) // CELL_M) * CELL_M
            for cx in range(x0, x1 + 1, CELL_M):
                for cy in range(y0, y1 + 1, CELL_M):
                    # 격자 안 5×5 점 중 하나가 도형 안이거나, 도형 꼭짓점이 격자 안이면 겹친다
                    hit = any(_in_ring(cx + (i + 0.5) * CELL_M / 5, cy + (k + 0.5) * CELL_M / 5, ring) for i in range(5) for k in range(5))
                    if not hit:
                        hit = any(cx <= px < cx + CELL_M and cy <= py < cy + CELL_M for px, py in ring)
                    if hit:
                        out.add(cell_at(cx, cy))
    return out, n


def trade_cells(con) -> set[str]:
    # 상권 경계(build_trade_geo)가 있으면 실제 경계와 겹친 격자, 없으면 면적이 같은 원으로 근사
    try:
        got = {r[0] for r in con.execute("SELECT DISTINCT cell FROM trade_cell_w")}
    except Exception:
        got = set()
    if got:
        return got
    out: set[str] = set()
    for a in con.execute("SELECT lat, lng, radius_m FROM trade_area WHERE radius_m IS NOT NULL"):
        x, y = to_5179(a["lat"], a["lng"])
        r = a["radius_m"]
        for cx in range(int((x - r) // CELL_M) * CELL_M, int((x + r) // CELL_M) * CELL_M + 1, CELL_M):
            for cy in range(int((y - r) // CELL_M) * CELL_M, int((y + r) // CELL_M) * CELL_M + 1, CELL_M):
                dx = max(cx - x, 0, x - (cx + CELL_M))
                dy = max(cy - y, 0, y - (cy + CELL_M))
                if dx * dx + dy * dy <= r * r:
                    out.add(cell_at(cx, cy))
    return out


def quantiles(values: list[float]) -> list[float]:
    v = sorted(values)
    if not v:
        return []
    return [round(v[min(len(v) - 1, int(round(p / 100 * (len(v) - 1))))], 1) for p in range(101)]


def main() -> None:
    con = office_db()
    con.executescript(DDL)

    # ── 격자 도형 (지도에 그릴 네 꼭짓점) ──
    cells = [r[0] for r in con.execute("SELECT cell FROM grid_cell")]
    have = {r[0] for r in con.execute("SELECT cell FROM grid_geo")}
    rows = []
    for c in cells:
        if c in have:
            continue
        x, y = cell_xy(c)
        pts = [from_5179(x, y), from_5179(x + CELL_M, y), from_5179(x + CELL_M, y + CELL_M), from_5179(x, y + CELL_M)]
        lats, lngs = [p[0] for p in pts], [p[1] for p in pts]
        rows.append((c, min(lats), min(lngs), max(lats), max(lngs), json.dumps([[round(p[1], 6), round(p[0], 6)] for p in pts])))
    con.executemany("INSERT OR REPLACE INTO grid_geo VALUES(?,?,?,?,?,?)", rows)

    # ── 1. 서울 상업지 격자 ──
    zone, nzone = zone_cells(raw_db())
    trade = trade_cells(con)
    data_cells = set(cells)
    con.execute("DELETE FROM commercial_cell")
    con.executemany("INSERT INTO commercial_cell VALUES(?,?)",
                    [(c, "both" if c in zone and c in trade else "zone" if c in zone else "trade")
                     for c in (zone | trade) & data_cells])
    commercial = (zone | trade) & data_cells
    log(f"서울 상업지 격자: {len(commercial):,}칸 (상업지역 도형 {nzone:,}개 → {len(zone & data_cells):,}칸, 상권 → {len(trade & data_cells):,}칸) / 자료 있는 격자 {len(data_cells):,}칸")

    # ── 2. 격자별 최근 4주 하루 평균 ──
    weeks = [r[0] for r in con.execute(f"SELECT DISTINCT week FROM living_grid_w ORDER BY week DESC LIMIT {WEEKS}")]
    con.execute("DELETE FROM living_cell")
    if not weeks:
        log("격자 생활인구가 아직 없어요")
        con.commit()
        return
    ph = ",".join("?" * len(weeks))
    pop: dict[tuple[str, str, int], float] = {}
    for r in con.execute(f"""SELECT cell, daytype, hour, SUM(pop_sum) * 1.0 / SUM(days) p FROM living_grid_w
                             WHERE week IN ({ph}) GROUP BY cell, daytype, hour""", weeks):
        pop[(r["cell"], r["daytype"], r["hour"])] = r["p"]
    xy = {c: cell_xy(c) for c in data_cells}
    nb = {c: [cell_at(x + dx * CELL_M, y + dy * CELL_M) for dy in (-1, 0, 1) for dx in (-1, 0, 1)] for c, (x, y) in xy.items()}
    out = []
    for (c, dt, h), p in pop.items():
        out.append((c, dt, h, round(p, 1), round(sum(pop.get((n, dt, h), 0.0) for n in nb[c]), 1)))
    con.executemany("INSERT INTO living_cell VALUES(?,?,?,?,?)", out)

    # ── 3. 비교 평균 ──
    con.execute("DELETE FROM living_ref")
    adong = dict(con.execute("SELECT cell, adong_code FROM grid_cell").fetchall())
    p9 = {(c, dt, h): v9 for c, dt, h, _, v9 in out}
    refs = []
    for dt in ("wd", "we"):
        for h in range(24):
            one = [pop[(c, dt, h)] for c in commercial if (c, dt, h) in pop]
            nine = [p9[(c, dt, h)] for c in commercial if (c, dt, h) in p9]
            if one:
                refs.append(("seoul1", dt, h, sum(one) / len(one), len(one), json.dumps(quantiles(one))))
            if nine:
                refs.append(("seoul9", dt, h, sum(nine) / len(nine), len(nine), json.dumps(quantiles(nine))))
            by_gu: dict[str, list[float]] = defaultdict(list)
            by_dong: dict[str, list[float]] = defaultdict(list)
            for c in data_cells:
                v = p9.get((c, dt, h))
                if v is None or not adong.get(c):
                    continue
                by_dong[adong[c]].append(v)
                if c in commercial:
                    by_gu[adong[c][:5]].append(v)
            refs += [(f"gu9:{k}", dt, h, sum(v) / len(v), len(v), None) for k, v in by_gu.items()]
            refs += [(f"dong9:{k}", dt, h, sum(v) / len(v), len(v), None) for k, v in by_dong.items()]
    con.executemany("INSERT INTO living_ref VALUES(?,?,?,?,?,?)", [(s, d, h, round(a, 1), n, q) for s, d, h, a, n, q in refs])

    # ── 4. 상권 중심 격자 ──
    con.execute("DELETE FROM trade_area_cell")
    con.executemany("INSERT INTO trade_area_cell VALUES(?,?)",
                    [(r["code"], cell_of(r["lat"], r["lng"])) for r in con.execute("SELECT code, lat, lng FROM trade_area")])

    s1 = con.execute("SELECT avg FROM living_ref WHERE scope='seoul1' AND daytype='wd' AND hour=14").fetchone()
    s9 = con.execute("SELECT avg FROM living_ref WHERE scope='seoul9' AND daytype='wd' AND hour=14").fetchone()
    set_meta(con, "living_ref_weeks", weeks)
    con.commit()
    log(f"유동인구 비교 기준: 격자 {len(out):,}행 · 평일 14시 서울 상업지 평균 1칸 {s1[0] if s1 else '-'}명, 9칸 {s9[0] if s9 else '-'}명 · 주 {weeks[-1]}~{weeks[0]}")


def top_pct(q: list[float], v: float) -> float | None:
    """분위값 101개에서 v 의 '상위 몇 %' (화면 쪽 계산과 같은 규칙)"""
    if not q:
        return None
    i = bisect_left(q, v)
    return round(max(0.0, 100 - i), 1)


if __name__ == "__main__":
    main()
