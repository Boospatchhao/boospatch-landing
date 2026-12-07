# -*- coding: utf-8 -*-
"""상권 영역 유동인구 (다음 작업 [2], 캔버스 C-21) — build_area 가 부른다

  python -m scripts.office.build_trade_geo            # 도형 + 값
  python -m scripts.office.build_trade_geo --geometry # 도형만 다시

  1. 도형 (geometry): 서울시 상권분석서비스(영역-상권) SHP (열린데이터광장 OA-15560, EPSG:5181)
       trade_area_geom   상권 경계(간소화, 경위도), 라벨 위치(도형 안쪽 가장 깊은 점), 넓이, 범위
       trade_cell_w      250m 격자와 상권이 겹친 넓이 비율 (격자 넓이 대비 0~1)
       building_trade    건물 좌표가 들어 있는 상권 ("이 상권 건물만 보기")
  2. 값 (values): build_living 이 만든 격자 하루 평균(living_cell)으로
       trade_living      상권 × 평일/주말 × 0~23시: 1ha당 인구, 서울 상업지 평균 대비 배수, 서울 상권 중 상위 %
       · 상권 인구 = Σ(격자 인구 × 겹친 비율). 격자 안 인구는 고르게 있다고 본다
       · 1ha당 인구 = 상권 인구 ÷ 상권 넓이(ha). 총인구를 쓰지 않는다 (큰 상권이 무조건 진해진다)
       · 서울 상업지 평균 1ha당 = 서울 상업지 격자 1칸 평균 ÷ 6.25ha (living_ref 'seoul1')
"""
from __future__ import annotations

import io
import json
import sys
import time
import urllib.request
import zipfile
from collections import defaultdict

from ._common import DATA, log, office_db

sys.stdout.reconfigure(encoding="utf-8")

SHP_URL = "https://datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do?&useCache=false"
SHP_FORM = b"infId=OA-15560&seqNo=&seq=5&infSeq=3"
SHP_REFERER = "https://data.seoul.go.kr/dataList/OA-15560/S/1/datasetView.do"
SHP_FILE = DATA / "raw" / "trdar_relm.zip"
SHP_MAX_AGE_DAYS = 90
CELL_M, CELL_HA = 250, 6.25
SIMPLIFY_M = 6

DDL = """
CREATE TABLE IF NOT EXISTS trade_area_geom(
  code TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT, poly TEXT NOT NULL,   -- [[[lng,lat],...], ...] 바깥 고리들
  label_lat REAL NOT NULL, label_lng REAL NOT NULL, area_m2 REAL NOT NULL, s REAL, w REAL, n REAL, e REAL);
CREATE INDEX IF NOT EXISTS trade_area_geom_lat ON trade_area_geom(s, n);
CREATE TABLE IF NOT EXISTS trade_cell_w(code TEXT NOT NULL, cell TEXT NOT NULL, frac REAL NOT NULL, PRIMARY KEY(code, cell));
CREATE INDEX IF NOT EXISTS trade_cell_w_cell ON trade_cell_w(cell);
CREATE TABLE IF NOT EXISTS building_trade(building_id INTEGER PRIMARY KEY, code TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS building_trade_code ON building_trade(code);
CREATE TABLE IF NOT EXISTS trade_living(
  code TEXT NOT NULL, daytype TEXT NOT NULL, hour INTEGER NOT NULL, per_ha REAL NOT NULL, multiple REAL, top_pct REAL,
  PRIMARY KEY(code, daytype, hour));
"""


def shp_zip() -> bytes:
    """상권 영역 SHP zip. 90일 안에 받은 게 있으면 그것을 쓴다"""
    if SHP_FILE.exists() and time.time() - SHP_FILE.stat().st_mtime < SHP_MAX_AGE_DAYS * 86400:
        return SHP_FILE.read_bytes()
    req = urllib.request.Request(SHP_URL, data=SHP_FORM, headers={
        "Referer": SHP_REFERER, "User-Agent": "Mozilla/5.0", "Content-Type": "application/x-www-form-urlencoded"})
    body = urllib.request.urlopen(req, timeout=120).read()
    if not body.startswith(b"PK"):
        if SHP_FILE.exists():
            log("  ! 상권 영역 파일을 새로 받지 못해 예전 파일을 써요")
            return SHP_FILE.read_bytes()
        raise RuntimeError("상권 영역 SHP 를 받지 못했어요")
    SHP_FILE.parent.mkdir(parents=True, exist_ok=True)
    SHP_FILE.write_bytes(body)
    return body


def geometry(con) -> None:
    import shapefile
    from pyproj import Transformer
    from shapely.ops import polylabel
    from shapely.geometry import Point, box, shape
    from shapely.ops import transform
    from shapely.strtree import STRtree

    from ._area_db import cell_at

    con.executescript(DDL)
    z = zipfile.ZipFile(io.BytesIO(shp_zip()))
    part = {i.filename.rsplit(".", 1)[1].lower(): i.filename for i in z.infolist()}
    r = shapefile.Reader(shp=io.BytesIO(z.read(part["shp"])), shx=io.BytesIO(z.read(part["shx"])),
                         dbf=io.BytesIO(z.read(part["dbf"])), encoding="utf-8")
    to_wgs = Transformer.from_crs(5181, 4326, always_xy=True).transform
    to_grid = Transformer.from_crs(5181, 5179, always_xy=True).transform
    known = {row[0] for row in con.execute("SELECT code FROM trade_area")}
    geoms, rows, weights = [], [], []
    for sr in r.iterShapeRecords():
        rec = sr.record.as_dict()
        code = str(rec["TRDAR_CD"])
        g = shape(sr.shape.__geo_interface__)
        if not g.is_valid:
            g = g.buffer(0)
        if g.is_empty:
            continue
        simple = g.simplify(SIMPLIFY_M, preserve_topology=True)
        wgs = transform(to_wgs, simple)
        polys = list(wgs.geoms) if wgs.geom_type == "MultiPolygon" else [wgs]
        rings = [[[round(x, 6), round(y, 6)] for x, y in p.exterior.coords] for p in polys]
        biggest = max(list(g.geoms) if g.geom_type == "MultiPolygon" else [g], key=lambda p: p.area)
        lab = polylabel(biggest, tolerance=5)
        lab_lng, lab_lat = to_wgs(lab.x, lab.y)
        s_, w_, n_, e_ = wgs.bounds[1], wgs.bounds[0], wgs.bounds[3], wgs.bounds[2]
        rows.append((code, rec["TRDAR_CD_N"], rec["TRDAR_SE_1"], json.dumps(rings, separators=(",", ":")),
                     round(lab_lat, 6), round(lab_lng, 6), round(g.area, 1), s_, w_, n_, e_))
        geoms.append((code, wgs))
        # 격자와 겹친 넓이 비율 (5179 에서 정사각형)
        gg = transform(to_grid, g)
        x0, y0, x1, y1 = gg.bounds
        for cx in range(int(x0 // CELL_M) * CELL_M, int(x1 // CELL_M) * CELL_M + 1, CELL_M):
            for cy in range(int(y0 // CELL_M) * CELL_M, int(y1 // CELL_M) * CELL_M + 1, CELL_M):
                a = gg.intersection(box(cx, cy, cx + CELL_M, cy + CELL_M)).area
                if a > 1:
                    weights.append((code, cell_at(cx, cy), round(a / (CELL_M * CELL_M), 4)))
    con.execute("DELETE FROM trade_area_geom")
    con.executemany("INSERT INTO trade_area_geom VALUES(?,?,?,?,?,?,?,?,?,?,?)", rows)
    con.execute("DELETE FROM trade_cell_w")
    con.executemany("INSERT INTO trade_cell_w VALUES(?,?,?)", weights)
    # 건물이 들어 있는 상권 (상권이 겹치면 더 작은 상권)
    tree = STRtree([g for _, g in geoms])
    con.execute("DELETE FROM building_trade")
    inside = []
    for bid, lat, lng in con.execute("SELECT id, lat, lng FROM building").fetchall():
        pt = Point(lng, lat)
        hit = [geoms[i] for i in tree.query(pt) if geoms[i][1].contains(pt)]
        if hit:
            inside.append((bid, min(hit, key=lambda h: h[1].area)[0]))
    con.executemany("INSERT INTO building_trade VALUES(?,?)", inside)
    con.commit()
    miss = len({r[0] for r in rows} - known)
    log(f"상권 영역: {len(rows):,}곳 (상권 표에 없는 코드 {miss}) · 격자 겹침 {len(weights):,}쌍 · 상권 안 건물 {len(inside):,}곳")


def values(con) -> None:
    con.executescript(DDL)
    area = {c: a for c, a in con.execute("SELECT code, area_m2 FROM trade_area_geom")}
    if not area:
        log("상권 영역 도형이 없어요. --geometry 를 먼저 돌려 주세요")
        return
    w: dict[str, list[tuple[str, float]]] = defaultdict(list)
    for code, cell, frac in con.execute("SELECT code, cell, frac FROM trade_cell_w"):
        w[code].append((cell, frac))
    pop: dict[tuple[str, str, int], float] = {}
    for cell, dt, h, p in con.execute("SELECT cell, daytype, hour, pop FROM living_cell"):
        pop[(cell, dt, h)] = p
    ref = {(dt, h): a / CELL_HA for dt, h, a in con.execute("SELECT daytype, hour, avg FROM living_ref WHERE scope='seoul1'")}
    out = []
    for dt in ("wd", "we"):
        for h in range(24):
            vals = {}
            for code, cells in w.items():
                have = [(pop[(c, dt, h)], f) for c, f in cells if (c, dt, h) in pop]
                # 자료가 있는 격자가 상권 넓이의 절반도 안 덮으면 값을 내지 않는다 (숫자를 지어내지 않는다)
                covered = sum(f for c, f in cells if (c, dt, h) in pop) * CELL_M * CELL_M
                if not have or covered < area[code] * 0.5:
                    continue
                vals[code] = sum(p * f for p, f in have) / (area[code] / 10_000)
            order = sorted(vals.items(), key=lambda kv: -kv[1])
            n = len(order)
            for i, (code, v) in enumerate(order):
                m = v / ref[(dt, h)] if ref.get((dt, h)) else None
                out.append((code, dt, h, round(v, 1), round(m, 3) if m is not None else None, round((i + 1) / n * 100, 1)))
    con.execute("DELETE FROM trade_living")
    con.executemany("INSERT INTO trade_living VALUES(?,?,?,?,?,?)", out)
    con.commit()
    ex = con.execute("""SELECT g.name, t.per_ha, t.multiple, t.top_pct FROM trade_living t JOIN trade_area_geom g ON g.code=t.code
                        WHERE t.daytype='wd' AND t.hour=14 ORDER BY t.multiple DESC LIMIT 3""").fetchall()
    s14 = ref.get(("wd", 14))
    log(f"상권 유동인구: {len({o[0] for o in out}):,}곳 · 평일 14시 서울 상업지 평균 1ha당 {s14:.0f}명 · 상위 {[(e[0], e[2]) for e in ex]}"
        if s14 else f"상권 유동인구: {len(out):,}행")


def main() -> None:
    con = office_db()
    geometry(con)
    if "--geometry" not in sys.argv:
        values(con)


if __name__ == "__main__":
    main()
