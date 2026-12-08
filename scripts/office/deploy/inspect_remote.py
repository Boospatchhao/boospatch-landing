# -*- coding: utf-8 -*-
"""이관 전 확인 — 대상 Supabase 프로젝트의 상태를 읽기만 한다 (2026-12-08)

  python -m scripts.office.deploy.inspect_remote

  · 접속 상태, 서버 버전, DB 용량, 스키마별·표별 용량(카탈로그만 본다. 기존 표의 행은 읽지 않는다)
  · 확장(PostGIS 유무), 연결 수, 오래 걸리는 질의
  · REST·Auth·Storage 응답 상태 (서비스 키가 새 방식 sb_secret 이어도 받는지)
  · 키 값과 접속 주소는 출력하지 않는다
"""
from __future__ import annotations

import sys
import time
import urllib.error
import urllib.request

import psycopg

from .._common import log
from . import _config

sys.stdout.reconfigure(encoding="utf-8")
SYSTEM = ("pg_catalog", "information_schema", "pg_toast")


def http(url: str, key: str) -> str:
    req = urllib.request.Request(url, headers={"apikey": key, "Authorization": f"Bearer {key}"})
    t = time.time()
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return f"{r.status} ({(time.time() - t) * 1000:.0f}ms)"
    except urllib.error.HTTPError as e:
        return f"{e.code} ({(time.time() - t) * 1000:.0f}ms)"
    except Exception as e:
        return f"실패: {type(e).__name__}"


def main() -> None:
    t = time.time()
    with psycopg.connect(_config.db_url(), connect_timeout=20, **_config.connect_kwargs()) as con:
        log(f"DB 접속 {(time.time() - t) * 1000:.0f}ms")
        q = lambda sql, *a: con.execute(sql, a).fetchall()
        log("버전:", q("show server_version")[0][0], "· 복구 중:", q("select pg_is_in_recovery()")[0][0])
        log("DB 용량:", q("select pg_size_pretty(pg_database_size(current_database())), pg_database_size(current_database())")[0])
        log("스키마별 용량 (표 + 인덱스)")
        for s, n, b in q("""select n.nspname, count(*), coalesce(sum(pg_total_relation_size(c.oid)),0)::bigint
                            from pg_class c join pg_namespace n on n.oid=c.relnamespace
                            where c.relkind in ('r','m','p') and n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_toast%%'
                            group by 1 order by 3 desc"""):
            log(f"  {s:22s} 표 {n:3d}개  {b / 1e6:8.2f}MB")
        log("public 스키마의 표 (이름과 용량, 통계상 행 수만)")
        for name, b, rows in q("""select c.relname, pg_total_relation_size(c.oid), c.reltuples::bigint from pg_class c join pg_namespace n on n.oid=c.relnamespace
                                  where n.nspname='public' and c.relkind in ('r','p') order by 2 desc"""):
            log(f"  {name:32s} {b / 1e6:7.2f}MB  약 {max(rows, 0):,}행")
        log("확장:", ", ".join(f"{n}({v})@{s}" for n, v, s in q("select e.extname, e.extversion, n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace order by 1")))
        log("설치할 수 있는 postgis:", q("select default_version from pg_available_extensions where name='postgis'"))
        log("연결:", q("select count(*), count(*) filter (where state='active') from pg_stat_activity where datname=current_database()")[0],
            "· 최대", q("show max_connections")[0][0])
        log("1분 넘게 도는 질의:", q("select count(*) from pg_stat_activity where state='active' and now()-query_start > interval '1 minute' and pid<>pg_backend_pid()")[0][0])
        log("office 스키마가 이미 있는지:", bool(q("select 1 from pg_namespace where nspname=%s", _config.schema())))
        t = time.time(); q("select 1"); log(f"왕복 시간 {(time.time() - t) * 1000:.0f}ms")
    base, key = _config.supabase_url().rstrip("/"), _config.service_key()
    log("서비스 키 방식:", "새 방식(sb_secret)" if key.startswith("sb_secret_") else "JWT")
    log("REST:", http(base + "/rest/v1/", key), "· Auth:", http(base + "/auth/v1/health", key), "· Storage 버킷 목록:", http(base + "/storage/v1/bucket", key))


if __name__ == "__main__":
    main()
