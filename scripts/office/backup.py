# -*- coding: utf-8 -*-
"""백업 — data/office/backups/ 에 날짜를 붙여 남기고 30일 지난 것은 지운다 (2026-12-08 대표 지시)

  python -m scripts.office.backup                       # 매일: 사용자 DB 전체 + 거래-건물 연결 (작다)
  python -m scripts.office.backup --full --tag before_rematch   # 큰 작업 앞: office.db 전체 (약 370MB)

  · 파일 이름: {이름}_{YYYYMMDD}[_{tag}].{db|json.gz}
  · office.db 는 다시 만들 수 있는 값이 대부분이라 매일은 '거래-건물 연결'만 남긴다. 매칭을 통째로 다시 돌리기 전에는 --full
  · 수집기가 쓰는 중에도 안전하게 sqlite3.backup 으로 뜬다 (파일 복사는 깨진 사본이 나온다)
"""
from __future__ import annotations

import argparse
import gzip
import json
import re
import sqlite3
import sys
from datetime import date, datetime, timedelta

from ._common import DATA, OFFICE_DB, log

sys.stdout.reconfigure(encoding="utf-8")
BACKUPS = DATA / "backups"
KEEP_DAYS = 30
USER_DB = DATA / "office_user.db"


def _copy_db(src, dst) -> None:
    a = sqlite3.connect(f"file:{src.as_posix()}?mode=ro", uri=True)
    b = sqlite3.connect(dst)
    with b:
        a.backup(b)
    a.close(); b.close()


def prune(today: date | None = None) -> int:
    """이름에 적힌 날짜가 30일 넘게 지난 백업을 지운다"""
    limit = (today or date.today()) - timedelta(days=KEEP_DAYS)
    n = 0
    for f in BACKUPS.glob("*"):
        m = re.search(r"_(\d{8})(?:_|\.)", f.name)
        if not m or not f.is_file():
            continue
        try:
            d = datetime.strptime(m.group(1), "%Y%m%d").date()
        except ValueError:
            continue
        if d < limit:
            f.unlink(); n += 1
    return n


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--full", action="store_true", help="office.db 전체도 뜬다")
    ap.add_argument("--tag", default="")
    a = ap.parse_args()
    BACKUPS.mkdir(parents=True, exist_ok=True)
    day = date.today().strftime("%Y%m%d")
    tag = f"_{re.sub(r'[^0-9A-Za-z_-]', '', a.tag)}" if a.tag else ""
    if USER_DB.exists():
        _copy_db(USER_DB, BACKUPS / f"office_user_{day}{tag}.db")
    if OFFICE_DB.exists():
        con = sqlite3.connect(f"file:{OFFICE_DB.as_posix()}?mode=ro", uri=True)
        cols = {r[1] for r in con.execute("PRAGMA table_info(deal)")}
        pick = [c for c in ("id", "building_id", "pnu", "match_note", "candidates", "rematch") if c in cols]
        rows = con.execute(f"SELECT {', '.join(pick)} FROM deal").fetchall()
        con.close()
        with gzip.open(BACKUPS / f"deal_links_{day}{tag}.json.gz", "wt", encoding="utf-8") as f:
            json.dump({"cols": pick, "rows": rows}, f, ensure_ascii=False)
        log(f"거래-건물 연결 {len(rows):,}건")
        if a.full:
            _copy_db(OFFICE_DB, BACKUPS / f"office_{day}{tag}.db")
            log("office.db 전체")
    log(f"백업 완료 → {BACKUPS.name}/, 30일 지난 백업 {prune()}개 삭제")


if __name__ == "__main__":
    main()
