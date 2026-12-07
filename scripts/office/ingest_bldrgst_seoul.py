# -*- coding: utf-8 -*-
"""서울시 건축물대장 전체를 로컬 표로 — 매칭이 건축HUB API(하루 1만 건 한도)를 거의 안 쓰게 한다.

  python -m scripts.office.ingest_bldrgst_seoul            # 세 표 모두 (약 8,000번 호출, 수십 분)
  python -m scripts.office.ingest_bldrgst_seoul --only title
  python -m scripts.office.ingest_bldrgst_seoul --if-older 7   # 마지막으로 받은 지 7일이 지났을 때만

출처: 서울 열린데이터광장 (서울시가 건축HUB 대장을 매일 옮겨 싣는다. 공공누리 1유형)
  · OA-22424 서울시 건축물대장 표제부   vBigDjrTitle    약 58만 건 — 대지위치, 대지면적, 연면적, 층수, 주용도, 사용승인일
  · OA-22425 서울시 건축물대장 층별개요 vBigDjrFlrOuln  약 303만 건 — 일반건축물 대장에 딸린 층만 남긴다
  · OA-22422 서울시 건축물대장 기본개요 vBigDjrBldrgst  약 441만 건 — 건물 이름. 표제부에 있는 대장 번호만 남긴다
대장 번호(BDRG_SN)는 건축HUB 의 mgmBldrgstPk 와 같은 번호다.

결과: data/office/bldrgst.db (gitignore). 새로 받은 표를 다 채운 뒤에 바꿔 끼우므로, 받는 중에도 매칭은 이전 표를 쓴다.
키(SEOUL_OPENAPI_KEY)는 .env.local 에서 읽고 출력하지 않는다.
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FuturesTimeout
from datetime import datetime

from ._common import DATA, SEOUL_GU, env_key, log, raw_db
from ._geo import dongs_of_gu

sys.stdout.reconfigure(encoding="utf-8")

BR_DB = DATA / "bldrgst.db"
PAGE = 1000           # 서울 OpenAPI 한 번에 최대 1,000건
WORKERS = 6

DDL = {
    "title": """CREATE TABLE {t}(
        bdrg_sn TEXT PRIMARY KEY, pnu TEXT, gu_code TEXT, dong_name TEXT, plat_plc TEXT, road_addr TEXT,
        ldgr_se TEXT, ldgr_kind TEXT, manx TEXT, dng_nm TEXT,
        siar REAL, bdar REAL, bdcvrt REAL, gfa REAL, fart_gfa REAL, fart REAL,
        main_use TEXT, etc_use TEXT, grnd INTEGER, udgd INTEGER, use_aprv TEXT,
        elv_p INTEGER, elv_e INTEGER, park_im INTEGER, park_om INTEGER, park_is INTEGER, park_os INTEGER,
        work_dttm TEXT)""",
    "floor": """CREATE TABLE {t}(
        bdrg_sn TEXT NOT NULL, flr_se TEXT, flr_no INTEGER, flr_no_nm TEXT, area REAL,
        main_use TEXT, etc_use TEXT, manx TEXT)""",
    "name": """CREATE TABLE {t}(bdrg_sn TEXT PRIMARY KEY, name TEXT)""",
}
INDEX = {
    "title": ["CREATE INDEX {t}_pnu ON {t}(pnu)"],
    "floor": ["CREATE INDEX {t}_sn ON {t}(bdrg_sn)"],
    "name": [],
}
SERVICE = {"title": "vBigDjrTitle", "floor": "vBigDjrFlrOuln", "name": "vBigDjrBldrgst"}


def br_db() -> sqlite3.Connection:
    DATA.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(BR_DB, timeout=120)
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT)")
    return con


def sn(v) -> str:
    """대장 번호는 실수로 올 때가 있다 (1017111257.0)"""
    if v in (None, ""):
        return ""
    try:
        return str(int(float(v)))
    except (TypeError, ValueError):
        return str(v).strip()


def f(v) -> float | None:
    try:
        return float(v) if v not in (None, "") else None
    except (TypeError, ValueError):
        return None


def i(v) -> int | None:
    x = f(v)
    return int(x) if x is not None else None


def fetch_page(key: str, svc: str, start: int) -> list[dict]:
    url = f"http://openapi.seoul.go.kr:8088/{key}/json/{svc}/{start}/{start + PAGE - 1}/"
    last = ""
    for attempt in range(6):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                d = json.loads(r.read().decode("utf-8", "replace"))
            body = d.get(svc)
            if body and body.get("RESULT", {}).get("CODE") == "INFO-000":
                return body.get("row") or []
            last = json.dumps(d.get("RESULT") or (body or {}).get("RESULT"), ensure_ascii=False)[:120]
            if "INFO-200" in last:     # 해당 데이터 없음 (끝)
                return []
        except Exception as e:     # 서버가 가끔 끊는다. 잠깐 쉬고 다시
            last = type(e).__name__
        time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"{svc} {start} 받기 실패: {last}")


def total_count(key: str, svc: str) -> int:
    url = f"http://openapi.seoul.go.kr:8088/{key}/json/{svc}/1/1/"
    with urllib.request.urlopen(url, timeout=60) as r:
        return int(json.loads(r.read().decode("utf-8"))[svc]["list_total_count"])


def dong_codes() -> dict[tuple[str, str], str]:
    """(구 이름, 법정동 이름) → 법정동 10자리. 법정동 목록은 raw.db 에 캐시돼 있다"""
    raw = raw_db()
    out = {}
    for gu, gname in SEOUL_GU.items():
        for d in dongs_of_gu(raw, gu):
            out[(gname, d["name"])] = d["code"]
    return out


def title_row(r: dict, codes: dict) -> tuple:
    gname = str(r.get("SGG_CD_NM") or "").replace("서울특별시", "").strip()
    dong = str(r.get("STDG_CD_NM") or "").strip()
    d10 = codes.get((gname, dong))
    bun, ji = str(r.get("MN_LOTNO") or "").strip().zfill(4), str(r.get("SUB_LOTNO") or "").strip().zfill(4)
    san = "2" if str(r.get("PLOT_SE_CD_NM") or "").strip() == "산" else "1"
    pnu = f"{d10}{san}{bun}{ji}" if d10 and bun.isdigit() and ji.isdigit() and bun.strip("0") else None
    road = None
    if r.get("NA_ROAD_CD_NM") and r.get("NA_MN_LOTNO"):
        sub = str(r.get("NA_SUB_LOTNO") or "").strip()
        under = "지하 " if str(r.get("NA_GUGSE_CD_NM") or "") == "지하" else ""
        road = f"서울특별시 {gname} {r['NA_ROAD_CD_NM']} {under}{r['NA_MN_LOTNO']}" + (f"-{sub}" if sub and sub != "0" else "")
    return (sn(r.get("BDRG_SN")), pnu, d10[:5] if d10 else None, dong, r.get("PLAT_PLC"), road,
            r.get("LDGR_SE_CD_NM"), r.get("LDGR_KIND_CD_NM"), r.get("MANX_SE_CD_NM"), (r.get("DNG_NM") or "").strip() or None,
            f(r.get("SIAR")), f(r.get("BDAR")), f(r.get("BDCVRT")), f(r.get("GFA")), f(r.get("FART_CMPTTN_GFA")),
            f(r.get("FART")), r.get("MN_USG_CD_NM"), r.get("ETC_USG_CN"), i(r.get("GRND_NOFL")), i(r.get("UDGD_NOFL")),
            (r.get("USE_APRV_YMD") or "").strip() or None,
            i(r.get("PSNGR_ELVTR_CNT")), i(r.get("EUSE_ELVTR_CNT")), i(r.get("INDR_MCNCL_CNTOM")), i(r.get("OTDR_MCNCL_CNTOM")),
            i(r.get("INDR_SFPRPL_CNTOM")), i(r.get("OTDR_SFPRPL_CNTOM")), r.get("WORK_DTTM"))


def ingest(con, key: str, what: str, keep: set[str] | None = None, codes: dict | None = None) -> int:
    svc = SERVICE[what]
    total = total_count(key, svc)
    tmp = f"{what}_new"
    con.execute(f"DROP TABLE IF EXISTS {tmp}")
    con.execute(DDL[what].format(t=tmp))
    starts = list(range(1, total + 1, PAGE))
    log(f"{what}: {total:,}건, {len(starts)}번 호출")
    n = 0
    t0 = time.time()
    ex = ThreadPoolExecutor(WORKERS * 2)

    def pages():
        """묶음으로 보내고, 4분 넘게 안 오는 페이지는 새로 받는다 (서버가 응답을 붙잡고 있는 일이 있었다)"""
        step = WORKERS * 4
        for b in range(0, len(starts), step):
            futs = [(s, ex.submit(fetch_page, key, svc, s)) for s in starts[b:b + step]]
            for s, fu in futs:
                try:
                    yield fu.result(timeout=240)
                except FuturesTimeout:
                    log(f"  {what} {s} 응답이 없어 다시 받아요")
                    yield fetch_page(key, svc, s)

    try:
        for k, rows in enumerate(pages(), 1):
            if what == "title":
                vals = [title_row(r, codes) for r in rows]
                con.executemany(f"INSERT OR REPLACE INTO {tmp} VALUES({','.join('?' * 28)})", vals)
            elif what == "floor":
                vals = [(sn(r.get("BDRG_SN")), r.get("FLR_SE_CD_NM"), i(r.get("FLR_NO")), r.get("FLR_NO_NM"),
                         f(r.get("AREA")), r.get("MN_USG_CD_NM"), r.get("ETC_USG_CN"), r.get("MANX_SE_CD_NM"))
                        for r in rows]
                vals = [v for v in vals if keep is None or v[0] in keep]
                con.executemany(f"INSERT INTO {tmp} VALUES(?,?,?,?,?,?,?,?)", vals)
            else:
                vals = [(sn(r.get("BDRG_SN")), (r.get("BLDG_NM") or "").strip()) for r in rows]
                vals = [v for v in vals if v[1] and (keep is None or v[0] in keep)]
                con.executemany(f"INSERT OR REPLACE INTO {tmp} VALUES(?,?)", vals)
            n += len(vals)
            if k % 200 == 0:
                con.commit()
                log(f"  {what} {k}/{len(starts)} ({time.time() - t0:.0f}초)")
    finally:
        ex.shutdown(wait=False, cancel_futures=True)
    if what == "title" and n < total * 0.98:
        raise RuntimeError(f"title: {n:,}/{total:,} 만 받음 — 바꿔 끼우지 않는다")
    for ddl in INDEX[what]:
        con.execute(ddl.format(t=tmp))
    con.execute(f"DROP TABLE IF EXISTS br_{what}")
    con.execute(f"ALTER TABLE {tmp} RENAME TO br_{what}")
    for ddl in INDEX[what]:   # 이름을 바꿔도 색인 이름은 그대로라 다시 만든다
        old = ddl.split()[2].format(t=tmp)
        con.execute(f"DROP INDEX IF EXISTS {old}")
        con.execute(ddl.format(t=f"br_{what}"))
    con.execute("INSERT OR REPLACE INTO meta VALUES(?,?)",
                (f"{what}_at", json.dumps({"at": datetime.now().isoformat(timespec="seconds"), "rows": n, "src_total": total})))
    con.commit()
    log(f"{what}: {n:,}건 저장 ({time.time() - t0:.0f}초)")
    return n


def last_at(con, what: str) -> datetime | None:
    r = con.execute("SELECT value FROM meta WHERE key=?", (f"{what}_at",)).fetchone()
    return datetime.fromisoformat(json.loads(r[0])["at"]) if r else None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=["title", "floor", "name"], action="append")
    ap.add_argument("--if-older", type=float, help="마지막으로 받은 지 이 날짜 수가 지났을 때만")
    a = ap.parse_args()
    key = env_key("SEOUL_OPENAPI_KEY")
    con = br_db()
    whats = a.only or ["title", "floor", "name"]
    if a.if_older is not None:
        whats = [w for w in whats if not (t := last_at(con, w)) or (datetime.now() - t).days >= a.if_older]
        if not whats:
            log("건축물대장 표: 아직 새로 받을 때가 아니에요")
            return
    if "title" in whats:
        ingest(con, key, "title", codes=dong_codes())
    keep = {r[0] for r in con.execute("SELECT bdrg_sn FROM br_title WHERE ldgr_se='일반'")}
    names_keep = {r[0] for r in con.execute("SELECT bdrg_sn FROM br_title")}
    if "floor" in whats:
        ingest(con, key, "floor", keep=keep)
    if "name" in whats:
        ingest(con, key, "name", keep=names_keep)
    no_pnu = con.execute("SELECT COUNT(*) FROM br_title WHERE pnu IS NULL").fetchone()[0]
    log(f"표제부 중 필지 번호를 못 만든 행: {no_pnu:,} (블록·롯트 지번, 이름이 바뀐 동 등)")


if __name__ == "__main__":
    main()
