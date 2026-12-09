# -*- coding: utf-8 -*-
"""서울 필지의 위치를 로컬 표로 — 대장에 있는 건물 전부에 핀을 찍기 위한 좌표 (2026-12-09 대표 지시).

  python -m scripts.office.ingest_parcels                 # 아직 안 받은 동만 이어서
  python -m scripts.office.ingest_parcels --share 0.9     # 오늘 VWorld 를 한도의 90% 까지 쓴다 (기본은 공통 값 70%)
  python -m scripts.office.ingest_parcels --gu 11680

출처: VWorld 연속지적도(LP_PA_CBND_BUBUN). 동마다 한 번에 1,000필지씩 받는다 (필지마다 부르지 않는다).
결과: data/office/parcel.db (gitignore)
  parcel(pnu, lat, lng, jiga, area, ring)   ring 은 대장에 건물이 있는 필지만 남긴다 (나머지는 NULL)
  parcel_dong(dong10, n, at)                다 받은 동
원본 응답은 raw.db 에 쌓지 않는다 (동 전체 도형이라 수백 MB). 호출 수는 raw.db call_count 에 같이 센다.
키(VWORLD_API_KEY)는 .env.local 에서 읽고 출력하지 않는다.
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
import time
import urllib.parse
from datetime import datetime

from . import _common
from ._common import DATA, SEOUL_GU, VWORLD, VWORLD_REFERER, BudgetReached, env_key, fetch, log, raw_db
from ._geo import dongs_of_gu, geom_area_m2, outer_ring, ring_centroid, round_ring, thin_ring

sys.stdout.reconfigure(encoding="utf-8")

PARCEL_DB = DATA / "parcel.db"
BR_DB = DATA / "bldrgst.db"
GAP = 0.15


def parcel_db() -> sqlite3.Connection:
    con = sqlite3.connect(PARCEL_DB, timeout=120)
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("""CREATE TABLE IF NOT EXISTS parcel(
        pnu TEXT PRIMARY KEY, lat REAL NOT NULL, lng REAL NOT NULL, jiga INTEGER, area REAL, ring TEXT) WITHOUT ROWID""")
    con.execute("CREATE TABLE IF NOT EXISTS parcel_dong(dong10 TEXT PRIMARY KEY, n INTEGER, at TEXT)")
    return con


def building_pnus(dong10: str) -> set[str]:
    """대장에 건물이 있는 필지 (도형을 남길 대상)"""
    br = sqlite3.connect(f"file:{BR_DB.as_posix()}?mode=ro", uri=True)
    out = {r[0] for r in br.execute("SELECT DISTINCT pnu FROM br_title WHERE pnu >= ? AND pnu < ?", (dong10, dong10 + "z"))}
    br.close()
    return out


def fetch_dong(raw, dong10: str):
    """(필지 목록, 실패사유). 실패하면 그 동은 저장하지 않는다"""
    key = env_key("VWORLD_API_KEY")
    feats: list[dict] = []
    page = 1
    while True:
        url = (f"{VWORLD}/req/data?service=data&request=GetFeature&data=LP_PA_CBND_BUBUN&format=json&size=1000"
               f"&page={page}&geometry=true&attrFilter={urllib.parse.quote(f'pnu:like:{dong10}')}"
               f"&domain=localhost&key={key}")
        _common._count_call(raw, "vworld")
        t0 = time.time()
        body, err = fetch(url, "vworld", referer=VWORLD_REFERER)
        if err:
            return None, err
        if '"status" : "NOT_FOUND"' in body:
            return feats, ""
        if '"status" : "OK"' not in body:
            return None, "오류 응답: " + body[:80].replace("\n", " ")
        r = json.loads(body)["response"]
        feats += r["result"]["featureCollection"]["features"]
        if page >= int(r.get("page", {}).get("total", 1)):
            return feats, ""
        page += 1
        wait = GAP - (time.time() - t0)
        if wait > 0:
            time.sleep(wait)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--gu")
    ap.add_argument("--share", type=float, help="오늘 VWorld 를 한도의 이 비율까지 쓴다")
    a = ap.parse_args()
    if a.share:
        if not 0 < a.share <= 0.95:
            raise SystemExit("--share 는 0.95 이하로")
        _common.BUDGET_SHARE = a.share
    raw = raw_db()
    con = parcel_db()
    done = {r[0] for r in con.execute("SELECT dong10 FROM parcel_dong")}
    total = saved = 0
    for gu in ([a.gu] if a.gu else list(SEOUL_GU)):
        for d in dongs_of_gu(raw, gu):
            dong10 = d["code"]
            if dong10 in done:
                continue
            try:
                feats, err = fetch_dong(raw, dong10)
            except BudgetReached as e:
                log("중단:", e)
                log(f"이번에 받은 동 {saved}개 · 필지 {total:,}개")
                return
            if feats is None:
                log(f"  {SEOUL_GU[gu]} {d['name']}: 실패 ({err}) — 다음 실행에서 다시")
                continue
            keep = building_pnus(dong10)
            rows, seen = [], set()
            for f in feats:
                p = f["properties"]
                g = f.get("geometry") or {}
                ring = outer_ring(g)
                if len(ring) < 4 or p["pnu"] in seen:
                    continue
                seen.add(p["pnu"])
                lat, lng = ring_centroid(ring)
                jiga = p.get("jiga")
                rows.append((p["pnu"], round(lat, 7), round(lng, 7), int(jiga) if str(jiga or "").isdigit() else None,
                             round(geom_area_m2(g), 1),
                             json.dumps(round_ring(ring) if len(ring) <= 80 else thin_ring(ring, 80), separators=(",", ":")) if p["pnu"] in keep else None))
            con.executemany("INSERT OR REPLACE INTO parcel VALUES(?,?,?,?,?,?)", rows)
            con.execute("INSERT OR REPLACE INTO parcel_dong VALUES(?,?,?)",
                        (dong10, len(rows), datetime.now().isoformat(timespec="seconds")))
            con.commit()
            total += len(rows)
            saved += 1
            if saved % 20 == 0:
                log(f"  … 동 {saved}개 · 필지 {total:,}개 ({SEOUL_GU[gu]} {d['name']})")
    n, nd = con.execute("SELECT COUNT(*) FROM parcel").fetchone()[0], con.execute("SELECT COUNT(*) FROM parcel_dong").fetchone()[0]
    log(f"필지 위치: 이번에 동 {saved}개 · 필지 {total:,}개 / 전체 동 {nd}개 · 필지 {n:,}개")


if __name__ == "__main__":
    main()
