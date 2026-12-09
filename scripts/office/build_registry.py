# -*- coding: utf-8 -*-
"""대장에 있는 비주거 건물을 전부 building 표에 넣는다 — 실거래가 없어도 핀이 찍히게 (2026-12-09 대표 지시).

  python -m scripts.office.build_registry            # 넣기·갱신
  python -m scripts.office.build_registry --dry      # 세기만

대상: 건축물대장 표제부가 있는 필지 중, 기존 분류 규칙(_rules.classify)으로
      근린생활(nls) · 업무(office) · 상가주택(mixed) · 그 밖의 비주거(other) 인 건물.
      주용도가 주택(단독·공동)이고 근린생활 층이 없는 건물은 뺀다. 건물이 없는 땅도 뺀다.
한 필지가 한 행이다 (building.pnu). 대장이 여러 개면 연면적이 가장 큰 대장을 대표로 쓴다 (매칭 쪽 upsert_building 과 같다).

building.reg   1 = 대장 기준으로 핀을 찍는 건물. 거래가 다 끊겨도 지우지 않는다 (match_buildings.prune_orphans)
building.light 1 = 대장과 필지 도형만으로 만든 행. 토지특성(용도지역·도로)과 층 표가 없다.
               이 건물에 거래가 붙으면 매칭이 토지특성과 층을 채우고 0 으로 바꾼다 (upsert_building)
가격은 넣지 않는다. 실거래가 있는 건물만 build_stats 가 최근 거래와 추정가를 채운다.

입력: data/office/bldrgst.db (ingest_bldrgst_seoul), data/office/parcel.db (ingest_parcels). 외부 호출 없음.
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from collections import Counter

from ._common import DATA, SEOUL_GU, log, office_db, raw_db, set_meta
from ._geo import dongs_of_gu
from ._rules import HOUSING, classify

sys.stdout.reconfigure(encoding="utf-8")

BR_DB = DATA / "bldrgst.db"
PARCEL_DB = DATA / "parcel.db"


def ensure_columns(con) -> None:
    cols = {r[1] for r in con.execute("PRAGMA table_info(building)")}
    if "reg" not in cols:
        con.execute("ALTER TABLE building ADD COLUMN reg INTEGER NOT NULL DEFAULT 0")
    if "light" not in cols:
        con.execute("ALTER TABLE building ADD COLUMN light INTEGER NOT NULL DEFAULT 0")
    # 가벼운 행의 층 구간 면적 합계(㎡): 지하 / 1층 / 2층 / 3층 이상. 층 표 전체 대신 이 4개만 둔다 (2026-12-09 대표 결정).
    # 화면은 이 값으로 임대 시세 합계를 낸다. 옥탑은 넣지 않는다
    for c in ("fa_b", "fa_1", "fa_2", "fa_3"):
        if c not in cols:
            con.execute(f"ALTER TABLE building ADD COLUMN {c} REAL")
    con.commit()


def ymd(s: str | None) -> str | None:
    p = (s or "").strip().split("-")
    if len(p) == 3 and all(x.strip().isdigit() for x in p) and len(p[0].strip()) == 4:
        y, m, d = (int(x) for x in p)
        if 1 <= m <= 12 and 1 <= d <= 31:
            return f"{y:04d}-{m:02d}-{d:02d}"
    return None


def rows_of_registry(br):
    """필지마다 (pnu, 대표 대장, 대장들) 을 차례로 준다"""
    cur = br.execute("SELECT * FROM br_title WHERE pnu IS NOT NULL AND length(pnu)=19 ORDER BY pnu")
    pnu, group = None, []
    for r in cur:
        if r["pnu"] != pnu:
            if group:
                yield pnu, group
            pnu, group = r["pnu"], []
        group.append(r)
    if group:
        yield pnu, group


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args()
    if not BR_DB.exists() or not PARCEL_DB.exists():
        log("대장 표나 필지 위치 표가 없어 건너뛰어요 (ingest_bldrgst_seoul, ingest_parcels 를 먼저)")
        return
    br = sqlite3.connect(f"file:{BR_DB.as_posix()}?mode=ro", uri=True)
    br.row_factory = sqlite3.Row
    br2 = sqlite3.connect(f"file:{BR_DB.as_posix()}?mode=ro", uri=True)
    pc = sqlite3.connect(f"file:{PARCEL_DB.as_posix()}?mode=ro", uri=True)
    done_dongs = {r[0] for r in pc.execute("SELECT dong10 FROM parcel_dong")}
    con = office_db()
    ensure_columns(con)
    raw = raw_db()
    dong_name = {d["code"]: d["name"] for gu in SEOUL_GU for d in dongs_of_gu(raw, gu)}

    existing = {r["pnu"]: (r["id"], r["light"]) for r in con.execute("SELECT id, pnu, light FROM building")}
    stats: Counter = Counter()
    in_scope: set[str] = set()
    ins, upd = [], []
    for pnu, titles in rows_of_registry(br):
        dong10 = pnu[:10]
        if dong10 not in dong_name:
            stats["서울 동 목록에 없는 필지"] += 1
            continue
        main = max(titles, key=lambda r: r["gfa"] or 0)
        main_use = main["main_use"] or ""
        floor_uses: list[str] = []
        bands = [0.0, 0.0, 0.0, 0.0]   # 지하, 1층, 2층, 3층 이상
        # 층 용도는 근린생활·주택이 섞였는지만 본다. 아파트 단지(집합·공동주택)는 층 표가 없어 보지 않는다
        if not (main["ldgr_se"] == "집합" and "공동주택" in main_use):
            # 매칭(upsert_building)과 같은 값: 대표 대장 층들의 주용도
            frows = br2.execute("SELECT main_use, flr_se, flr_no, area FROM br_floor WHERE bdrg_sn=?", (main["bdrg_sn"],)).fetchall()
            floor_uses = [r[0] or "" for r in frows]
            for _u, se, no, ar in frows:
                if not ar or "옥탑" in (se or ""):
                    continue
                k = 0 if se == "지하" else 1 if (no or 0) <= 1 else 2 if no == 2 else 3
                bands[k] += ar
        kind = classify(main_use, floor_uses, True)
        if kind == "other" and (not main_use or any(h in main_use for h in HOUSING)):
            stats["뺌: 주택·용도 없음"] += 1
            continue
        in_scope.add(pnu)
        stats[f"대상 {kind}"] += 1
        if pnu in existing and not existing[pnu][1]:
            continue                       # 거래로 만든 온전한 행은 그대로 둔다 (reg 만 아래에서 켠다)
        if dong10 not in done_dongs:
            stats["필지 위치를 아직 안 받은 동"] += 1
            continue
        p = pc.execute("SELECT lat, lng, jiga, area, ring FROM parcel WHERE pnu=?", (pnu,)).fetchone()
        if not p or not p[4]:
            stats["필지 도형 없음"] += 1
            continue
        lat, lng, jiga, parea, ring_json = p
        ring = json.loads(ring_json)
        land_area = parea or None
        base_area = (main["siar"] or 0) or (land_area or 0)
        total_area = sum(r["gfa"] or 0 for r in titles) or None
        bcr = main["bdcvrt"] or None
        far = main["fart"] or None
        if base_area:
            if not bcr:
                arch = sum(r["bdar"] or 0 for r in titles)
                bcr = round(arch / base_area * 100, 2) if arch else None
            if not far:
                vl = sum(r["fart_gfa"] or 0 for r in titles)
                far = round(vl / base_area * 100, 2) if vl else None
        parking = int(sum((r[k] or 0) for r in titles for k in ("park_im", "park_om", "park_is", "park_os")))
        elev = int(sum((r[k] or 0) for r in titles for k in ("elv_p", "elv_e")))
        nm = br2.execute("SELECT name FROM br_name WHERE bdrg_sn=?", (main["bdrg_sn"],)).fetchone()
        bon, bu = pnu[11:15].lstrip("0") or "0", pnu[15:19].lstrip("0")
        jibun = f"{dong_name[dong10]} {'산 ' if pnu[10] == '2' else ''}{bon}" + (f"-{bu}" if bu else "")
        gu = pnu[:5]
        vals = (jibun, f"서울특별시 {SEOUL_GU[gu]} {jibun}", (main["road_addr"] or "").strip() or None,
                (nm[0].strip() or None) if nm and nm[0] else None, gu, dong10, dong_name[dong10], kind,
                land_area, total_area, main_use or None, int(main["grnd"] or 0), int(main["udgd"] or 0),
                ymd(main["use_aprv"]), bcr, far, parking, elev, lat, lng, ring_json, jiga,
                *(round(x, 2) if x else None for x in bands))
        lngs, lats = [q[0] for q in ring], [q[1] for q in ring]
        box = (min(lngs), max(lngs), min(lats), max(lats))
        if pnu in existing:
            upd.append((*vals, existing[pnu][0]))
        else:
            ins.append((pnu, *vals, box))

    # 대상에서 빠진 가벼운 행 (대장에서 사라졌거나 용도가 주택으로 바뀜): 거래가 없으면 지운다
    gone = [r["id"] for r in con.execute(
        "SELECT id, pnu FROM building b WHERE light=1 AND NOT EXISTS (SELECT 1 FROM deal d WHERE d.building_id=b.id)")
        if r["pnu"] not in in_scope]
    for k in sorted(stats):
        log(f"  {k}: {stats[k]:,}")
    log(f"대장 건물: 대상 필지 {len(in_scope):,} · 새로 넣을 {len(ins):,} · 갱신할 {len(upd):,} · 지울 {len(gone):,} · 이미 있던 건물 {len(existing):,}")
    if a.dry:
        return

    con.execute("BEGIN")
    con.executemany(
        """UPDATE building SET jibun=?,jibun_addr=?,road_addr=?,name=?,gu_code=?,dong_code=?,dong_name=?,kind=?,
             land_area=?,total_area=?,main_use=?,floors_up=?,floors_down=?,approved_date=?,bcr=?,far=?,
             parking=?,elevators=?,lat=?,lng=?,polygon=?,land_price=?,fa_b=?,fa_1=?,fa_2=?,fa_3=? WHERE id=? AND light=1""", upd)
    for row in ins:
        cur = con.execute(
            """INSERT INTO building(pnu,jibun,jibun_addr,road_addr,name,gu_code,dong_code,dong_name,kind,
                 land_area,total_area,main_use,floors_up,floors_down,approved_date,bcr,far,
                 parking,elevators,lat,lng,polygon,land_price,fa_b,fa_1,fa_2,fa_3,reg,light)
               VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,1)""", row[:-1])
        con.execute("INSERT INTO building_rtree VALUES(?,?,?,?,?)", (cur.lastrowid, *row[-1]))
    for bid in gone:
        for t, col in (("building_area_link", "building_id"), ("building_trade", "building_id"),
                       ("building_rtree", "id"), ("building", "id")):
            con.execute(f"DELETE FROM {t} WHERE {col}=?", (bid,))
    # reg: 대상 필지에 있는 건물 전부 (거래로 만든 행 포함)
    con.execute("CREATE TEMP TABLE _scope(pnu TEXT PRIMARY KEY)")
    con.executemany("INSERT INTO _scope VALUES(?)", [(p,) for p in in_scope])
    con.execute("UPDATE building SET reg = pnu IN (SELECT pnu FROM _scope)")
    con.execute("DROP TABLE _scope")
    set_meta(con, "registry_built", {"scope": len(in_scope), "inserted": len(ins), "updated": len(upd), "removed": len(gone)})
    con.commit()
    n = con.execute("SELECT COUNT(*), SUM(reg), SUM(light) FROM building").fetchone()
    log(f"건물 표: 전체 {n[0]:,} · 대장 기준 {n[1]:,} · 가벼운 행 {n[2]:,}")


if __name__ == "__main__":
    main()
