# -*- coding: utf-8 -*-
"""SQLite 와 Supabase office 스키마의 표 구조 대조 (읽기만 한다)

  python -m scripts.office.deploy.compare_schema          # 표로 출력 (마크다운)
  python -m scripts.office.deploy.compare_schema --quiet  # 다른 곳만

보는 것: 열 이름, NOT NULL, 기본값, 기본키, 유일 제약, 인덱스, 외래키, 체크 제약.
자료형은 일부러 바꿔 옮기므로(INTEGER → integer/bigint, REAL → double precision) 여기서 다르다고 세지 않는다.
다른 곳이 하나라도 있으면 종료 코드 1.
"""
from __future__ import annotations

import re
import sqlite3
import sys

import psycopg

from .._common import DATA
from . import _config
from .mirror_to_supabase import EXTRA_INDEX, LOCAL_ONLY, PIVOT, SKIP, SKIP_UNIQUE, USER_TABLES, default_sql, tables_of

sys.stdout.reconfigure(encoding="utf-8")


def sqlite_shape(con: sqlite3.Connection, t: str) -> dict:
    cols = con.execute(f'PRAGMA table_info("{t}")').fetchall()
    sql = con.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (t,)).fetchone()[0] or ""
    idx = []
    for _, name, uniq, origin, _partial in con.execute(f'PRAGMA index_list("{t}")').fetchall():
        icols = tuple(r[2] for r in con.execute(f'PRAGMA index_info("{name}")'))
        if origin != "pk":
            idx.append((icols, bool(uniq)))
    return {
        "cols": [c[1] for c in cols],
        "notnull": {c[1] for c in cols if c[3]},
        "default": {c[1]: str(c[4]).strip() for c in cols if c[4] is not None},
        "pk": tuple(c[1] for c in sorted(cols, key=lambda c: c[5]) if c[5]),
        "unique": {i for i, u in idx if u},
        "index": {i for i, u in idx if not u},
        "fk": len(con.execute(f'PRAGMA foreign_key_list("{t}")').fetchall()),
        "check": len(re.findall(r"\bCHECK\s*\(", sql, re.I)),
    }


def pg_shape(pg: psycopg.Connection, schema: str, t: str) -> dict | None:
    cols = pg.execute("SELECT column_name, is_nullable, column_default, is_identity FROM information_schema.columns WHERE table_schema=%s AND table_name=%s ORDER BY ordinal_position", (schema, t)).fetchall()
    if not cols:
        return None
    idx = pg.execute("""SELECT i.indisprimary, i.indisunique, array(SELECT a.attname FROM unnest(i.indkey) WITH ORDINALITY k(attnum, ord)
                               JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.attnum ORDER BY k.ord)
                        FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace
                        WHERE n.nspname=%s AND c.relname=%s""", (schema, t)).fetchall()
    con = dict(pg.execute("""SELECT contype::text, count(*) FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
                             WHERE n.nspname=%s AND c.relname=%s GROUP BY 1""", (schema, t)).fetchall())
    dflt = {}
    for name, _null, d, ident in cols:
        if d is not None and ident != "YES":
            dflt[name] = re.sub(r"::[a-z ]+$", "", d.strip())   # 'pending'::text → 'pending'
    return {
        "cols": [c[0] for c in cols], "notnull": {c[0] for c in cols if c[1] == "NO"}, "default": dflt,
        "identity": {c[0] for c in cols if c[3] == "YES"},
        "pk": next((tuple(i[2]) for i in idx if i[0]), ()),
        "unique": {tuple(i[2]) for i in idx if i[1] and not i[0]},
        "index": {tuple(i[2]) for i in idx if not i[1]},
        "fk": con.get("f", 0), "check": con.get("c", 0),
    }


def compare(t: str, a: dict, b: dict | None, user: bool) -> tuple[list[str], list[str]]:
    """(칸에 적을 값들, 다른 점 목록)"""
    if b is None:
        return ["-"] * 7, ["대상에 표가 없음"]
    diff = []
    if a["cols"] != b["cols"]:
        diff.append(f"열 다름: SQLite 에만 {sorted(set(a['cols']) - set(b['cols']))}, Supabase 에만 {sorted(set(b['cols']) - set(a['cols']))}")
    need_nn = a["notnull"] | set(a["pk"])
    if need_nn - b["notnull"]:
        diff.append(f"NOT NULL 빠짐: {sorted(need_nn - b['notnull'])}")
    extra_nn = b["notnull"] - need_nn
    for c, v in a["default"].items():
        if c in b.get("identity", ()):
            continue
        if b["default"].get(c) != v:
            diff.append(f"기본값 다름: {c} (SQLite {v}, Supabase {b['default'].get(c)})" + ("" if default_sql(v) else " — 식이라 자동으로 못 옮김"))
    if set(b["default"]) - set(a["default"]):
        diff.append(f"Supabase 에만 기본값: {sorted(set(b['default']) - set(a['default']))}")
    if a["pk"] != b["pk"]:
        diff.append(f"기본키 다름: SQLite {a['pk']}, Supabase {b['pk']}")
    a["unique"] -= {c for (tt, c) in SKIP_UNIQUE if tt == t}   # 일부러 Supabase 에 만들지 않는 것 (mirror_to_supabase.SKIP_UNIQUE)
    if a["unique"] - b["unique"]:
        diff.append(f"유일 제약 빠짐: {sorted(a['unique'] - b['unique'])}")
    if b["unique"] - a["unique"]:
        diff.append(f"Supabase 에만 유일 제약: {sorted(b['unique'] - a['unique'])}")
    if a["index"] - b["index"] - b["unique"]:
        diff.append(f"인덱스 빠짐: {sorted(a['index'] - b['index'])}")
    if a["fk"] != b["fk"]:
        diff.append(f"외래키 수 다름: SQLite {a['fk']}, Supabase {b['fk']}")
    if a["check"] != b["check"]:
        diff.append(f"체크 제약 수 다름: SQLite {a['check']}, Supabase {b['check']}")
    added = len(b["index"] - a["index"])
    cells = [str(len(a["cols"])), f"{len(need_nn)}" + (f" (+{len(extra_nn)})" if extra_nn else ""), str(len(a["default"])), ", ".join(a["pk"]) or "없음",
             str(len(a["unique"])), f"{len(a['index'])}" + (f" (+{added})" if added else ""), f"{a['fk']} / {a['check']}"]
    return cells, diff


def main() -> None:
    quiet = "--quiet" in sys.argv
    schema = _config.schema()
    src = sqlite3.connect(f"file:{(DATA / 'office.db').as_posix()}?mode=ro", uri=True)
    usr = sqlite3.connect(f"file:{(DATA / 'office_user.db').as_posix()}?mode=ro", uri=True)
    bad = 0
    rows, notes = [], []
    with psycopg.connect(_config.db_url(), connect_timeout=20, **_config.connect_kwargs()) as pg:
        for db, user in ((src, False), (usr, True)):
            for t in tables_of(db):
                if t in SKIP and not user:
                    continue
                if t in LOCAL_ONLY:
                    exists = pg_shape(pg, schema, t) or pg_shape(pg, schema, t + "_a")
                    rows.append((t, ["-"] * 7, "로컬에만 둠" + (" — 대상에 남아 있음" if exists else "")))
                    bad += 1 if exists else 0
                    continue
                a = sqlite_shape(db, t)
                if t in PIVOT:   # 시각 24개를 배열 한 행으로 묶은 표 + 같은 이름의 뷰
                    keys, vals = PIVOT[t]
                    b = pg_shape(pg, schema, t + "_a")
                    view = pg.execute("SELECT column_name FROM information_schema.columns WHERE table_schema=%s AND table_name=%s ORDER BY ordinal_position", (schema, t)).fetchall()
                    d = []
                    if b is None or b["pk"] != tuple(keys):
                        d.append(f"배열 표의 기본키가 {keys} 가 아님")
                    if sorted(c[0] for c in view) != sorted(a["cols"]):
                        d.append("뷰의 열이 SQLite 표와 다름")
                    rows.append((t, [str(len(a["cols"])), "뷰", "-", ", ".join(a["pk"]), "-", "-", "-"], "같음 (배열 표 + 뷰. 기본키는 시각을 뺀 열)" if not d else "; ".join(d)))
                    bad += 1 if d else 0
                    continue
                cells, d = compare(t, a, pg_shape(pg, schema, t), user)
                ident = ""
                if user and a["pk"] == ("id",):
                    b = pg_shape(pg, schema, t)
                    ident = " · id 자동 번호 있음" if b and "id" in b["identity"] else " · id 자동 번호 없음"
                    if "없음" in ident:
                        d.append("id 자동 번호(AUTOINCREMENT) 빠짐")
                rows.append((t, cells, ("같음" + ident) if not d else "; ".join(d)))
                bad += 1 if d else 0
        # 화면만 쓰는 표 (SQLite 원본 없음)
        extra = pg.execute("SELECT tablename FROM pg_tables WHERE schemaname=%s", (schema,)).fetchall()
        known = {r[0] for r in rows} | {t + "_a" for t in PIVOT}
        for (t,) in extra:
            if t not in known:
                notes.append(t)
    print("| 표 | 열 | NOT NULL | 기본값 | 기본키 | 유일 | 인덱스 | 외래키 / 체크 | 대조 결과 |")
    print("|---|---:|---:|---:|---|---:|---:|---|---|")
    for t, cells, res in rows:
        if quiet and res.startswith(("같음", "로컬에만 둠")) and "남아 있음" not in res:
            continue
        print(f"| `{t}` | " + " | ".join(cells) + f" | {res} |")
    print(f"\n표 {len(rows)}개 · 다른 표 {bad}개" + (f" · Supabase 에만 있는 표: {', '.join(sorted(notes))}" if notes else ""))
    print("괄호 안 (+n): Supabase 쪽에 더 있는 것 — NOT NULL 은 기본키 열, 인덱스는 SQLite 의 rtree·자동 인덱스를 대신해 넣은 것")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
