# -*- coding: utf-8 -*-
"""Supabase office 스키마의 사용자 데이터를 로컬 파일로 백업 (읽기만 한다)

  python -m scripts.office.deploy.backup_remote          # 백업만
  python -m scripts.office.deploy.backup_remote --pull   # 백업하고, 로컬 office_user.db 를 Supabase 의 내용으로 맞춘다 (매일 수집 첫머리)

화면이 Supabase 를 읽고 쓰기 시작한 뒤로는 제보·조사 요청·현장조사·사진 기록의 원본이 Supabase 에 있다
(로컬 office_user.db 는 전환 전 상태에서 멈춘다). 매일 수집이 올리기 전에 이 표들을 내려받아
data/office/backups/supabase_user_YYYYMMDD.json.gz 로 남긴다. 30일 지난 것은 backup.py 의 규칙으로 지운다.
office 스키마만 읽는다. 접속 정보는 출력하지 않는다.
"""
from __future__ import annotations

import gzip
import json
import sys
from datetime import date

import psycopg
from psycopg import sql as S

from ..backup import BACKUPS, prune
from .._common import log
from . import _config
from .mirror_to_supabase import USER_TABLES

sys.stdout.reconfigure(encoding="utf-8")
TABLES = (*USER_TABLES, "admin_login_fail")


def main() -> None:
    schema = _config.schema()
    BACKUPS.mkdir(parents=True, exist_ok=True)
    out: dict = {"schema": schema, "tables": {}}
    with psycopg.connect(_config.db_url(), connect_timeout=20, **_config.connect_kwargs()) as pg:
        have = {r[0] for r in pg.execute("SELECT tablename FROM pg_tables WHERE schemaname=%s", (schema,))}
        for t in TABLES:
            if t not in have:
                continue
            cur = pg.execute(S.SQL("SELECT * FROM {}.{} ORDER BY 1").format(S.Identifier(schema), S.Identifier(t)))
            out["tables"][t] = {"cols": [d.name for d in cur.description], "rows": [list(r) for r in cur.fetchall()]}
    f = BACKUPS / f"supabase_user_{date.today():%Y%m%d}.json.gz"
    with gzip.open(f, "wt", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, default=str)
    if "--pull" in sys.argv:
        pull(out["tables"])
    log("Supabase 사용자 데이터 백업:", ", ".join(f"{t} {len(v['rows'])}행" for t, v in out["tables"].items()), f"→ {BACKUPS.name}/{f.name} · 30일 지난 백업 {prune()}개 삭제")


def pull(tables: dict) -> None:
    """내려받은 사용자 데이터를 로컬 office_user.db 에 그대로 넣는다 (수집의 통계 단계가 현장조사·제보를 이 파일에서 읽는다).
    로컬 파일은 이 직전에 backup.py 가 날짜를 붙여 백업해 둔다. 한 묶음으로 바꿔서 도중에 실패하면 로컬도 그대로다"""
    import sqlite3
    from ..backup import USER_DB
    if not USER_DB.exists():
        return
    con = sqlite3.connect(USER_DB, timeout=30)
    try:
        with con:
            for t in USER_TABLES:
                if t not in tables:
                    continue
                local = [r[1] for r in con.execute(f'PRAGMA table_info("{t}")')]
                if not local:
                    continue
                cols = [c for c in tables[t]["cols"] if c in local]
                idx = [tables[t]["cols"].index(c) for c in cols]
                con.execute(f'DELETE FROM "{t}"')
                con.executemany(f'INSERT INTO "{t}"({", ".join(cols)}) VALUES({", ".join("?" * len(cols))})', [[r[i] for i in idx] for r in tables[t]["rows"]])
        log("로컬 office_user.db 를 Supabase 의 사용자 데이터로 맞춤:", ", ".join(f"{t} {len(tables[t]['rows'])}행" for t in USER_TABLES if t in tables))
    finally:
        con.close()


if __name__ == "__main__":
    main()
