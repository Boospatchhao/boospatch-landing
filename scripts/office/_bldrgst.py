# -*- coding: utf-8 -*-
"""로컬 건축물대장 표 (data/office/bldrgst.db, ingest_bldrgst_seoul.py 가 채운다).

건축HUB API 응답과 같은 키 이름으로 돌려준다 — 매칭 규칙 코드는 출처를 몰라도 된다.
표가 없으면 available() 가 False 이고, 매칭은 예전처럼 API 를 쓴다.
"""
from __future__ import annotations

import sqlite3
from functools import lru_cache

from ._common import DATA

BR_DB = DATA / "bldrgst.db"
_con: sqlite3.Connection | None = None


def _db() -> sqlite3.Connection | None:
    global _con
    if _con is None and BR_DB.exists():
        c = sqlite3.connect(f"file:{BR_DB.as_posix()}?mode=ro", uri=True, timeout=60, check_same_thread=False)
        c.row_factory = sqlite3.Row
        if c.execute("SELECT 1 FROM sqlite_master WHERE name='br_title'").fetchone():
            _con = c
    return _con


def available() -> bool:
    return _db() is not None


def _has(table: str) -> bool:
    c = _db()
    return bool(c and c.execute("SELECT 1 FROM sqlite_master WHERE name=?", (table,)).fetchone())


def _ymd(s: str | None) -> str:
    return (s or "").replace("-", "")[:8]


def _title(r: sqlite3.Row, name: str | None) -> dict:
    pnu = r["pnu"] or ""
    return {
        "mgmBldrgstPk": r["bdrg_sn"], "bun": pnu[11:15], "ji": pnu[15:19],
        "platGbCd": "1" if pnu[10:11] == "2" else "0",
        "regstrGbCdNm": r["ldgr_se"], "regstrKindCdNm": r["ldgr_kind"], "mainAtchGbCdNm": r["manx"],
        "dongNm": r["dng_nm"], "bldNm": name or "", "platPlc": r["plat_plc"], "newPlatPlc": r["road_addr"] or "",
        "platArea": r["siar"], "archArea": r["bdar"], "bcRat": r["bdcvrt"], "totArea": r["gfa"],
        "vlRatEstmTotArea": r["fart_gfa"], "vlRat": r["fart"],
        "mainPurpsCdNm": r["main_use"], "etcPurps": r["etc_use"],
        "grndFlrCnt": r["grnd"], "ugrndFlrCnt": r["udgd"], "useAprDay": _ymd(r["use_aprv"]),
        "rideUseElvtCnt": r["elv_p"], "emgenUseElvtCnt": r["elv_e"],
        "indrMechUtcnt": r["park_im"], "oudrMechUtcnt": r["park_om"],
        "indrAutoUtcnt": r["park_is"], "oudrAutoUtcnt": r["park_os"],
    }


def _names(sns: list[str]) -> dict[str, str]:
    c = _db()
    if not sns or not _has("br_name"):
        return {}
    q = ",".join("?" * len(sns))
    return {r[0]: r[1] for r in c.execute(f"SELECT bdrg_sn, name FROM br_name WHERE bdrg_sn IN ({q})", sns)}


def titles_of_pnu(pnu: str) -> list[dict]:
    rows = _db().execute("SELECT * FROM br_title WHERE pnu=?", (pnu,)).fetchall()
    names = _names([r["bdrg_sn"] for r in rows])
    return [_title(r, names.get(r["bdrg_sn"])) for r in rows]


@lru_cache(maxsize=64)
def titles_of_dong(dong10: str) -> tuple[dict, ...]:
    """동 전체 표제부 (이름은 붙이지 않는다 — 후보 찾기에는 필요 없다)"""
    rows = _db().execute("SELECT * FROM br_title WHERE pnu >= ? AND pnu < ?", (dong10, dong10 + "z")).fetchall()
    return tuple(_title(r, None) for r in rows)


def floors_of_pnu(pnu: str) -> list[dict]:
    """그 필지 일반건축물 대장들의 층별개요. 층 표가 아직 없으면 None 대신 [] 이 아니라 None 을 돌려 API 로 넘긴다"""
    if not _has("br_floor"):
        return None  # type: ignore[return-value]
    c = _db()
    out = []
    for r in c.execute("""SELECT f.* FROM br_floor f JOIN br_title t ON t.bdrg_sn=f.bdrg_sn
                          WHERE t.pnu=?""", (pnu,)):
        se = r["flr_se"] or ""
        out.append({"mgmBldrgstPk": r["bdrg_sn"], "flrGbCd": "10" if se == "지하" else ("30" if "옥탑" in se else "20"),
                    "flrGbCdNm": se, "flrNo": r["flr_no"], "flrNoNm": r["flr_no_nm"], "area": r["area"],
                    "mainPurpsCdNm": r["main_use"], "etcPurps": r["etc_use"], "mainAtchGbCdNm": r["manx"]})
    return out
