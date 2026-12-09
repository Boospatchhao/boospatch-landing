# -*- coding: utf-8 -*-
"""SQLite → Supabase Postgres, 표·열 이름 그대로 옮기기 (2026-12-08 대표 승인 방식)

  python -m scripts.office.deploy.mirror_to_supabase --check    # 용량만 확인 (쓰지 않는다)
  python -m scripts.office.deploy.mirror_to_supabase --apply    # 스키마를 만들고 옮긴다
  python -m scripts.office.deploy.mirror_to_supabase --apply --only building,deal   # 일부 표만 다시

원칙
  · 스키마(기본 office, _config.schema()) 안에서만 만든다. public 등 다른 스키마는 건드리지 않는다
  · 표·열 이름은 SQLite 와 같다. INTEGER → bigint, REAL → double precision, TEXT → text
  · 화면이 읽는 수집 결과(office.db)는 표를 비우고 다시 채운다 (다시 돌려도 같은 결과)
  · 사용자가 쓰는 표(제보, 조사 요청, 사진, 현장조사 — office_user.db)는 대상이 비어 있을 때만 옮긴다 (운영 데이터를 덮지 않는다)
  · 생활인구 두 표(living_grid_w, living_cell)는 시각 24개를 배열 한 행으로 묶어 넣고, 원래 모양의 뷰를 같은 이름으로 둔다
    → 조회 SQL 은 그대로, 용량은 1/10 수준
  · 모든 표에 RLS 를 켜고 정책은 만들지 않는다 (서버의 직접 접속만 읽고 쓴다)
  · 옮기기 전에 DB 용량을 재서, 조직 사용량과 합쳐 무료 한도의 80%(400MB)를 넘으면 멈춘다
  · 키 값과 접속 주소는 출력하지 않는다
"""
from __future__ import annotations

import argparse
import sqlite3
import sys
import time

import psycopg
from psycopg import sql as S

from .._common import DATA, log
from . import _config

sys.stdout.reconfigure(encoding="utf-8")

FREE_DB_MB, SAFE_SHARE = 500, 0.8
SKIP = {"building_rtree_rowid", "building_rtree_node", "building_rtree_parent", "rent_survey"}   # rent_survey 는 사용자 DB 것이 원본
# 요약(building_area_summary)을 만드는 데만 쓰는 원자료. 화면이 읽지 않으므로 Supabase 에 올리지 않고 로컬 office.db 에만 둔다
# (2026-12-08 대표 결정. 전에 올린 것이 있으면 지운다)
LOCAL_ONLY = {"trade_area_store", "trade_area_sales", "trade_area_pop", "living_grid_w", "living_dong_w", "subway_hourly", "subway_daily",
              # 건물-상권 연결은 요약 표(building_area_summary)를 만들 때만 쓴다. 화면은 요약 표만 읽는다 (건물 15만 곳이 되면서 뺌, 2026-12-09)
              "building_area_link"}
USER_TABLES = ("rent_report", "survey_request", "building_photo", "rent_survey")
# 시각별 행을 배열 한 행으로 묶는 표: 표 → (묶는 열, 값 열들)
PIVOT = {"living_grid_w": (("cell", "week", "daytype"), ("pop_sum", "days")),
         "living_cell": (("cell", "daytype"), ("pop", "pop9")),
         "living_dong_w": (("adong_code", "week", "daytype"), ("pop_sum", "days", "ages_json"))}   # 2026-12-08 추가 (30MB → 약 1/3)
# 배열 원소 자료형: (배열, 뷰에서 내보낼 때). 따로 적지 않은 값은 4바이트 실수면 충분하다(유효 숫자 7자리)
ARR = {"days": ("smallint[]", "bigint"), "ages_json": ("text[]", "text"), ("living_dong_w", "pop_sum"): ("double precision[]", "double precision")}
ARR_DEFAULT = ("real[]", "double precision")
arr_type = lambda t, v: ARR.get((t, v)) or ARR.get(v) or ARR_DEFAULT
# 분기 자료는 최근 8분기만 올린다 (화면은 최근 분기와 1년 전 분기만 읽는다). 로컬 office.db 는 그대로 두고,
# 올리지 않은 분기는 data/office/archive/ 에 파일로도 남긴다
QUARTER_KEEP = {"trade_area_store": 8, "trade_area_sales": 8}
# Supabase 에는 만들지 않는 유일 인덱스. 건물 표는 수집이 통째로 다시 넣기만 하고 화면은 필지번호로 찾지 않는다.
# 유일성은 로컬 SQLite 가 지킨다. 건물 15만 곳에서 약 10MB 라 뺀다 (2026-12-09, office 300MB 기준)
SKIP_UNIQUE = {("building", ("pnu",))}
EXTRA_INDEX = {   # SQLite 의 rtree·자동 인덱스를 대신하는 것
    # 지도 범위 조회는 상자 겹침(&&)으로 한다 (app/office/_data/dbx.ts translate). 건물 15만 곳에서 btree 두 개보다 빠르고 작다
    "building_rtree": ["USING gist (box(point(min_lng,min_lat),point(max_lng,max_lat)))", "(id)"],
    # 건물 15만 곳: 건물 수 세기와 이름 검색이 표 전체(83MB)를 읽지 않고 인덱스만 읽게 한다 (2026-12-09: 표를 훑는 조회가 1~8초 걸리고 다른 조회까지 밀렸다)
    #  · 세기용: 필터가 보는 열을 전부 담는다 (queries.ts filterWhere, queryUnknown)
    #  · 검색용: 최근 거래순으로 놓고 찾는 글자와 돌려줄 열을 담는다 (queries.ts searchBuildings)
    # 인덱스만 읽으려면 올린 뒤 VACUUM 이 필요하다 (main 끝에서 한다)
    "building": ["(kind, gu_code) INCLUDE (reg, last_deal_amount, last_deal_date, land_area, approved_date, road_class, zoning)",
                 # 정렬은 dbx.translate 가 내는 모양 그대로 (DESC 마다 NULLS LAST). 다르면 이 인덱스 순서를 못 쓰고 표를 훑는다
                 "(last_deal_date DESC NULLS LAST, id DESC NULLS LAST) INCLUDE (kind, reg, last_deal_amount, jibun_addr, name, road_addr, lat, lng)"],
    "deal": ["(deal_ym)"],
    "area_stat": ["(level, lat)"],
    "trade_area": ["(lat)"],
    "subway_station": ["(lat)"],
    "rent_report": ["(building_id)"],
}
TYPES = {"INTEGER": "bigint", "INT": "bigint", "REAL": "double precision", "TEXT": "text", "": "text"}


def pg_type(decl: str, con: sqlite3.Connection | None = None, t: str = "", col: str = "") -> str:
    """INTEGER 는 값이 작으면 integer(4바이트), 금액처럼 크거나 커질 수 있으면 bigint"""
    typ = TYPES.get((decl or "").upper().split("(")[0].strip(), "text")
    if typ == "bigint" and con is not None:
        if any(w in col for w in MONEY):
            return "bigint"
        mx = con.execute(f'SELECT MAX(ABS("{col}")) FROM "{t}"').fetchone()[0] or 0
        return "bigint" if mx > 20_000_000 else "integer"
    return typ


MONEY = ("amount", "estimate", "low", "high", "_part", "ppy", "deposit", "rent", "fee", "flpop", "weekday", "weekend", "male", "female",
         "first_at", "locked_until", "income")


def default_sql(dflt) -> str:
    """SQLite 열 기본값 → Postgres 에 그대로 쓸 수 있는 것만 (숫자, 작은따옴표 문자열). 그 밖의 식은 옮기지 않고 대조 도구가 알려 준다"""
    import re
    v = "" if dflt is None else str(dflt).strip()
    return v if re.fullmatch(r"-?\d+(\.\d+)?|'[^']*'", v) else ""


def tables_of(con: sqlite3.Connection) -> list[str]:
    return [r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]


def ddl(con: sqlite3.Connection, t: str, schema: str) -> list[S.Composed]:
    cols = con.execute(f'PRAGMA table_info("{t}")').fetchall()   # cid, name, type, notnull, dflt, pk
    out = []
    if t in PIVOT:
        keys, vals = PIVOT[t]
        base = t + "_a"
        defs = [S.SQL("{} {} NOT NULL").format(S.Identifier(c[1]), S.SQL(pg_type(c[2]))) for c in cols if c[1] in keys]
        defs += [S.SQL("{} {}").format(S.Identifier(v), S.SQL(arr_type(t, v)[0])) for v in vals]
        out.append(S.SQL("CREATE TABLE IF NOT EXISTS {}.{} ({}, PRIMARY KEY ({}))").format(
            S.Identifier(schema), S.Identifier(base), S.SQL(", ").join(defs), S.SQL(", ").join(map(S.Identifier, keys))))
        # 원래 모양(시각마다 한 행)의 뷰. 값이 없는 시각은 내보내지 않는다
        sel = [S.SQL("a.{}").format(S.Identifier(k)) for k in keys] + [S.SQL("(h - 1) AS hour")]
        for v in vals:
            typ = arr_type(t, v)[1]
            sel.append(S.SQL("(a.{}[h])::{} AS {}").format(S.Identifier(v), S.SQL(typ), S.Identifier(v)))
        out.append(S.SQL("CREATE OR REPLACE VIEW {}.{} AS SELECT {} FROM {}.{} a CROSS JOIN generate_series(1, 24) h WHERE a.{}[h] IS NOT NULL").format(
            S.Identifier(schema), S.Identifier(t), S.SQL(", ").join(sel), S.Identifier(schema), S.Identifier(base), S.Identifier(vals[0])))
        return out
    defs = []
    for _, name, typ, notnull, dflt, _pk in cols:
        d = S.SQL("{} {}").format(S.Identifier(name), S.SQL(pg_type(typ, con, t, name)))
        if notnull:
            d += S.SQL(" NOT NULL")
        if default_sql(dflt):
            d += S.SQL(" DEFAULT ") + S.SQL(default_sql(dflt))
        defs.append(d)
    pk = [c[1] for c in sorted(cols, key=lambda c: c[5]) if c[5]]
    if t in USER_TABLES and pk == ["id"]:   # 새 행의 id 를 DB 가 붙인다
        defs[[c[1] for c in cols].index("id")] = S.SQL("id bigint GENERATED BY DEFAULT AS IDENTITY")
    if pk:
        defs.append(S.SQL("PRIMARY KEY ({})").format(S.SQL(", ").join(map(S.Identifier, pk))))
    out.append(S.SQL("CREATE TABLE IF NOT EXISTS {}.{} ({})").format(S.Identifier(schema), S.Identifier(t), S.SQL(", ").join(defs)))
    for (iname,) in con.execute("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name=? AND sql IS NOT NULL", (t,)):
        icols = [r[2] for r in con.execute(f'PRAGMA index_info("{iname}")')]
        uniq = con.execute("SELECT 1 FROM pragma_index_list(?) WHERE name=? AND \"unique\"=1", (t, iname)).fetchone()
        out.append(S.SQL("CREATE {} INDEX IF NOT EXISTS {} ON {}.{} ({})").format(
            S.SQL("UNIQUE" if uniq else ""), S.Identifier(iname), S.Identifier(schema), S.Identifier(t), S.SQL(", ").join(map(S.Identifier, icols))))
    # 표 정의 안의 UNIQUE(...) 제약: SQLite 는 이름 없는 자동 인덱스로 만든다(sql 이 비어 위에서 빠진다). 같은 제약을 고유 인덱스로 만든다.
    # 이것이 없으면 INSERT OR IGNORE(→ ON CONFLICT DO NOTHING)가 겹치는 행을 걸러내지 못한다 (조사 요청 하루 한 번)
    for iname, origin in con.execute("SELECT name, origin FROM pragma_index_list(?)", (t,)).fetchall():
        if origin == "u":
            icols = [r[2] for r in con.execute(f'PRAGMA index_info("{iname}")')]
            if (t, tuple(icols)) in SKIP_UNIQUE:
                continue
            out.append(S.SQL("CREATE UNIQUE INDEX IF NOT EXISTS {} ON {}.{} ({})").format(
                S.Identifier(f"{t}_uq_{'_'.join(icols)}"[:60]), S.Identifier(schema), S.Identifier(t), S.SQL(", ").join(map(S.Identifier, icols))))
    # 이미 만들어 둔 표에도 기본값과 NOT NULL 을 맞춘다 (CREATE TABLE IF NOT EXISTS 는 있는 표를 바꾸지 않는다)
    for _, name, _typ, notnull, dflt, _pk in cols:
        if default_sql(dflt):
            out.append(S.SQL("ALTER TABLE {}.{} ALTER COLUMN {} SET DEFAULT ").format(S.Identifier(schema), S.Identifier(t), S.Identifier(name)) + S.SQL(default_sql(dflt)))
        if notnull:
            out.append(S.SQL("ALTER TABLE {}.{} ALTER COLUMN {} SET NOT NULL").format(S.Identifier(schema), S.Identifier(t), S.Identifier(name)))
    # 인덱스 이름에 정의의 해시를 넣는다 (정의를 바꾸면 새 이름으로 만들어지고, 예전 것은 main 에서 지운다)
    for expr in EXTRA_INDEX.get(t, []):
        out.append(S.SQL("CREATE INDEX IF NOT EXISTS {} ON {}.{} {}").format(S.Identifier(extra_index_name(t, expr)), S.Identifier(schema), S.Identifier(t), S.SQL(expr)))
    return out


def extra_index_name(t: str, expr: str) -> str:
    import zlib
    return f"{t}_x{zlib.crc32(expr.encode()) & 0xffff:04x}"


def copy_table(src: sqlite3.Connection, pg: psycopg.Connection, t: str, schema: str) -> int:
    cols = [c[1] for c in src.execute(f'PRAGMA table_info("{t}")')]
    n = 0
    if t in PIVOT:
        keys, vals = PIVOT[t]
        target = t + "_a"
        pg.execute(S.SQL("TRUNCATE {}.{}").format(S.Identifier(schema), S.Identifier(target)))
        with pg.cursor().copy(S.SQL("COPY {}.{} ({}) FROM STDIN").format(
                S.Identifier(schema), S.Identifier(target), S.SQL(", ").join(map(S.Identifier, keys + vals)))) as cp:
            cur_key, arrs = None, None
            q = f'SELECT {", ".join(keys)}, hour, {", ".join(vals)} FROM "{t}" ORDER BY {", ".join(keys)}'
            for row in src.execute(q):
                k = row[: len(keys)]
                if k != cur_key:
                    if cur_key is not None:
                        cp.write_row((*cur_key, *arrs)); n += 1
                    cur_key, arrs = k, [[None] * 24 for _ in vals]
                h = row[len(keys)]
                if 0 <= h < 24:
                    for i in range(len(vals)):
                        arrs[i][h] = row[len(keys) + 1 + i]
            if cur_key is not None:
                cp.write_row((*cur_key, *arrs)); n += 1
        return n
    where = ""
    if t in QUARTER_KEEP:
        qs = [r[0] for r in src.execute(f'SELECT DISTINCT quarter FROM "{t}" ORDER BY quarter DESC')]
        keep, old = qs[: QUARTER_KEEP[t]], qs[QUARTER_KEEP[t]:]
        archive_quarters(src, t, old)
        where = " WHERE quarter IN ({})".format(", ".join("'" + q.replace("'", "") + "'" for q in keep))
        log(f"  {t}: 분기 {len(qs)}개 중 최근 {len(keep)}개만 올림" + (f" (보관 파일로 남긴 분기 {len(old)}개)" if old else " (지운 분기 없음)"))
    pg.execute(S.SQL("TRUNCATE {}.{}").format(S.Identifier(schema), S.Identifier(t)))
    with pg.cursor().copy(S.SQL("COPY {}.{} ({}) FROM STDIN").format(
            S.Identifier(schema), S.Identifier(t), S.SQL(", ").join(map(S.Identifier, cols)))) as cp:
        for row in src.execute(f'SELECT {", ".join(chr(34) + c + chr(34) for c in cols)} FROM "{t}"' + where):
            cp.write_row(row); n += 1
    return n


def archive_quarters(src: sqlite3.Connection, t: str, quarters: list[str]) -> None:
    """Supabase 에 올리지 않는 분기를 data/office/archive/{표}_{분기}.csv.gz 로 남긴다 (이미 있으면 그대로 둔다)"""
    import csv
    import gzip
    out = DATA / "archive"
    for q in quarters:
        f = out / f"{t}_{q}.csv.gz"
        if f.exists():
            continue
        out.mkdir(parents=True, exist_ok=True)
        cur = src.execute(f'SELECT * FROM "{t}" WHERE quarter=?', (q,))
        with gzip.open(f, "wt", encoding="utf-8", newline="") as fh:
            w = csv.writer(fh)
            w.writerow([d[0] for d in cur.description])
            w.writerows(cur)


def sizes(pg: psycopg.Connection, schema: str) -> list[tuple[str, int, int]]:
    return pg.execute("""SELECT c.relname, pg_total_relation_size(c.oid), c.reltuples::bigint FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                         WHERE n.nspname=%s AND c.relkind='r' ORDER BY 2 DESC""", (schema,)).fetchall()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--office-limit-mb", type=float, default=300, help="office 스키마가 이 값을 넘으면 올리지 않고 전부 되돌린다")
    ap.add_argument("--measure", action="store_true", help="올린 것처럼 전부 넣어 용량만 재고 되돌린다 (Supabase 는 그대로)")
    ap.add_argument("--only", default="")
    ap.add_argument("--recreate", action="store_true", help="수집 결과 표를 지우고 다시 만든다 (자료형을 바꿨을 때). 사용자 표는 그대로 둔다")
    ap.add_argument("--other-mb", type=float, default=18, help="조직의 다른 프로젝트가 쓰는 DB 용량 (대시보드 조직 사용량 71MB − 이 프로젝트 53MB, 2026-12-08)")
    ap.add_argument("--expect-mb", type=float, default=70, help="office 스키마 예상 용량 (원자료 표를 뺀 뒤)")
    a = ap.parse_args()
    schema = _config.schema()
    src = sqlite3.connect(f"file:{(DATA / 'office.db').as_posix()}?mode=ro", uri=True)
    usr = sqlite3.connect(f"file:{(DATA / 'office_user.db').as_posix()}?mode=ro", uri=True)
    only = {x for x in a.only.split(",") if x}
    with psycopg.connect(_config.db_url(), connect_timeout=20, autocommit=True, **_config.connect_kwargs()) as pg:
        db_mb = pg.execute("SELECT pg_database_size(current_database())").fetchone()[0] / 1e6
        have_mb = sum(s for _, s, _ in sizes(pg, schema)) / 1e6
        after = (db_mb - have_mb) + a.other_mb + max(a.expect_mb, have_mb)
        limit = FREE_DB_MB * SAFE_SHARE
        log(f"이 프로젝트 DB {db_mb:.0f}MB (그중 {schema} 스키마 {have_mb:.0f}MB) · 다른 프로젝트 {a.other_mb:.0f}MB · 옮긴 뒤 조직 전체 약 {after:.0f}MB / 기준 {limit:.0f}MB")
        if after > limit:
            raise SystemExit("조직 전체 예상 용량이 400MB 를 넘어요. 옮기지 않고 멈춰요")
        if not (a.apply or a.measure):
            return
        # 올리기 전체를 한 묶음(트랜잭션)으로 한다. 도중에 실패하면 전부 되돌아가 Supabase 는 실패 전 상태 그대로다 (일부 표만 새 값인 상태가 남지 않는다).
        # 묶음이 끝날 때까지(약 40초) 화면의 조회는 예전 값을 기다렸다가 새 값을 읽는다. 매일 04시대에 돈다 (2026-12-08 대표 지시)
        t0 = time.time()
        measured: dict = {}
        with pg.transaction():
            pg.execute("SET LOCAL lock_timeout = '60s'")
            pg.execute("SET LOCAL statement_timeout = '15min'")
            pg.execute(S.SQL("CREATE SCHEMA IF NOT EXISTS {}").format(S.Identifier(schema)))
            if not only:   # 로컬에만 두는 원자료가 대상에 남아 있으면 지운다 (이 스키마 안에서만)
                for t in sorted(LOCAL_ONLY):
                    for rel in (t, t + "_a"):
                        kind = pg.execute("SELECT c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=%s AND c.relname=%s", (schema, rel)).fetchone()
                        if kind:
                            pg.execute(S.SQL("DROP {} {}.{} CASCADE").format(S.SQL("VIEW" if kind[0] == "v" else "TABLE"), S.Identifier(schema), S.Identifier(rel)))
                            log(f"  {rel}: 대상에서 지움 (로컬에만 둔다)")
            for db, names, user in ((src, [t for t in tables_of(src) if t not in SKIP and t not in LOCAL_ONLY], False), (usr, [t for t in tables_of(usr)], True)):
                for t in names:
                    if only and t not in only:
                        continue
                    if a.recreate and not user:   # 이 스키마 안의 수집 결과 표만 지운다
                        pg.execute(S.SQL("DROP VIEW IF EXISTS {}.{}").format(S.Identifier(schema), S.Identifier(t))) if t in PIVOT else None
                        pg.execute(S.SQL("DROP TABLE IF EXISTS {}.{}").format(S.Identifier(schema), S.Identifier(t + "_a" if t in PIVOT else t)))
                    if not user and t not in PIVOT and not a.recreate:
                        # 로컬 표에 열이 늘거나 줄었으면 대상 표를 새로 만든다 (수집 결과 표는 매번 통째로 다시 넣는다). 사용자 표는 건드리지 않는다
                        have_cols = {r[0] for r in pg.execute("SELECT column_name FROM information_schema.columns WHERE table_schema=%s AND table_name=%s", (schema, t))}
                        want_cols = {r[1] for r in db.execute(f'PRAGMA table_info("{t}")')}
                        if have_cols and have_cols != want_cols:
                            pg.execute(S.SQL("DROP TABLE {}.{} CASCADE").format(S.Identifier(schema), S.Identifier(t)))
                            log(f"  {t}: 열이 바뀌어 새로 만듦 ({', '.join(sorted(want_cols ^ have_cols))})")
                    if t in PIVOT:   # 전에 시각마다 한 행인 표로 올린 것이 있으면 지운다 (같은 이름의 뷰를 만들 자리)
                        kind = pg.execute("SELECT c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=%s AND c.relname=%s", (schema, t)).fetchone()
                        if kind and kind[0] == "r":
                            pg.execute(S.SQL("DROP TABLE {}.{}").format(S.Identifier(schema), S.Identifier(t)))
                    for stmt in ddl(db, t, schema):
                        pg.execute(stmt)
                    if t in EXTRA_INDEX:   # 정의가 바뀌어 안 쓰게 된 보조 인덱스를 지운다 (이 표의 {표}_x…, {표}_g 이름만)
                        want = {extra_index_name(t, e) for e in EXTRA_INDEX[t]}
                        for (iname,) in pg.execute("SELECT indexname FROM pg_indexes WHERE schemaname=%s AND tablename=%s", (schema, t)).fetchall():
                            skipped = {f"{t}_uq_{'_'.join(c)}"[:60] for (tt, c) in SKIP_UNIQUE if tt == t}
                            if ((iname.startswith(f"{t}_x") or iname == f"{t}_g") and iname not in want) or iname in skipped:
                                pg.execute(S.SQL("DROP INDEX {}.{}").format(S.Identifier(schema), S.Identifier(iname)))
                    if user:
                        n_have = pg.execute(S.SQL("SELECT COUNT(*) FROM {}.{}").format(S.Identifier(schema), S.Identifier(t))).fetchone()[0]
                        if n_have:
                            log(f"  {t}: 대상에 {n_have}행이 있어 건너뜀 (사용자 데이터는 덮지 않는다)")
                            continue
                    t1 = time.time()
                    with pg.transaction():
                        n = copy_table(db, pg, t, schema)
                        if user and n:   # id 를 이어 붙이게 시퀀스를 맞춘다
                            pg.execute(S.SQL("SELECT setval(pg_get_serial_sequence({}, 'id'), (SELECT COALESCE(MAX(id), 1) FROM {}.{}))").format(
                                S.Literal(f"{schema}.{t}"), S.Identifier(schema), S.Identifier(t)))
                    log(f"  {t}: {n:,}행 ({time.time() - t1:.1f}초)")
            # 관리자 로그인 실패 기록 (화면이 쓰는 표)
            pg.execute(S.SQL("CREATE TABLE IF NOT EXISTS {}.admin_login_fail (ip text PRIMARY KEY, fails bigint NOT NULL, first_at bigint NOT NULL, locked_until bigint NOT NULL DEFAULT 0)").format(S.Identifier(schema)))
            # RLS: 켜고 정책은 만들지 않는다. API(anon, authenticated)에는 스키마 사용 권한도 주지 않는다
            for (t,) in pg.execute("SELECT tablename FROM pg_tables WHERE schemaname=%s", (schema,)).fetchall():
                pg.execute(S.SQL("ALTER TABLE {}.{} ENABLE ROW LEVEL SECURITY").format(S.Identifier(schema), S.Identifier(t)))
                pg.execute(S.SQL("ANALYZE {}.{}").format(S.Identifier(schema), S.Identifier(t)))   # 이 스키마의 표만 (다른 스키마는 건드리지 않는다)
            # 넣은 뒤 실제 용량을 잰다. 기준(400MB)을 넘으면 확정하지 않고 전부 되돌린다 (예상값이 아니라 잰 값으로 막는다)
            new_sizes = sizes(pg, schema)
            new_total = sum(s for _, s, _ in new_sizes) / 1e6
            real_after = (db_mb - have_mb) + a.other_mb + new_total
            measured.update(office_mb=round(new_total, 1), org_mb=round(real_after, 1), tables=[(n, round(s / 1e6, 2), r) for n, s, r in new_sizes if s >= 500_000])
            if real_after > limit and not a.measure:
                raise RuntimeError(f"넣어 보니 조직 전체 {real_after:.0f}MB 로 기준 {limit:.0f}MB 를 넘어요")
            # office 스키마 기준 (2026-12-09 대표 지시: 300MB 를 넘기 전에 멈추고 먼저 알린다. Supabase Pro 전환 전까지)
            if new_total > a.office_limit_mb and not a.measure:
                raise RuntimeError(f"넣어 보니 office 스키마가 {new_total:.1f}MB 로 기준 {a.office_limit_mb:.0f}MB 를 넘어요")
            if a.measure:
                raise psycopg.Rollback()
        if a.measure:
            for name, mb, rows in measured["tables"]:
                log(f"  {name:22s} {mb:7.2f}MB  약 {max(rows, 0):,}행")
            log(f"잰 값 (되돌림, Supabase 는 그대로): {schema} 스키마 {measured['office_mb']}MB · 이 프로젝트의 다른 스키마 {db_mb - have_mb:.1f}MB · 다른 프로젝트 {a.other_mb:.0f}MB(대시보드에서 읽은 값) → 조직 전체 {measured['org_mb']}MB / 기준 {limit:.0f}MB · {time.time() - t0:.0f}초")
            return
        log(f"옮기기 {time.time() - t0:.0f}초")
        # 인덱스만 읽는 조회(건물 수, 검색)는 표가 '전부 보임'으로 표시돼 있어야 한다. 통째로 새로 넣은 표는 VACUUM 을 해야 그렇게 된다
        for t in ("building", "building_rtree", "building_area_summary"):
            if not only or t in only:
                try:
                    pg.execute(S.SQL("VACUUM (ANALYZE) {}.{}").format(S.Identifier(schema), S.Identifier(t)))
                except Exception as e:   # 못 해도 올리기는 끝난 것이다 (조회가 조금 느릴 뿐)
                    log(f"  VACUUM {t} 실패: {type(e).__name__}")
        total = 0
        for name, size, rows in sizes(pg, schema):
            total += size
            if size >= 50_000:
                log(f"  {name:22s} {size / 1e6:7.2f}MB  약 {max(rows, 0):,}행")
        db_after = pg.execute('SELECT pg_database_size(current_database())').fetchone()[0] / 1e6
        log(f"{schema} 스키마 합계 {total / 1e6:.1f}MB · DB 전체 {db_after:.0f}MB")
        if not only:
            write_result({"ok": True, "office_mb": round(total / 1e6, 1), "db_mb": round(db_after, 1), "sec": round(time.time() - t0)})


def write_result(d: dict) -> None:
    """올리기 결과를 data/office/logs/last_upload.json 에 남긴다 (매일 수집 기록과 아침 확인용. 비밀 값은 넣지 않는다)"""
    import json
    from datetime import datetime
    logs = DATA / "logs"
    logs.mkdir(parents=True, exist_ok=True)
    (logs / "last_upload.json").write_text(json.dumps({"at": datetime.now().isoformat(timespec="seconds"), **d}, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:   # 실패하면 묶음 전체가 되돌아간다. 오류 종류와 첫 줄만 남긴다 (접속 주소가 섞이지 않게)
        if "--apply" in sys.argv or "--measure" in sys.argv:
            msg = str(e).splitlines()[0][:200] if str(e) else ""
            import re as _re
            msg = _re.sub(r"postgres(?:ql)?://\S+|host=\S+|[\w.-]+\.supabase\.com", "<접속 정보>", msg)
            if "--apply" in sys.argv:
                write_result({"ok": False, "error": type(e).__name__, "message": msg, "rolled_back": True})
            log("올리기 실패. 전부 되돌렸어요:", type(e).__name__, msg)
        sys.exit(2)
