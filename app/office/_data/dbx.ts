/* ==========================================================================
   DB 어댑터 (server-only) — 조회 코드가 SQLite 와 Supabase(Postgres) 를 같은 모양으로 쓴다 (2026-12-08)
     · 설정값 하나로 바꿔 끼운다: OFFICE_DB_BACKEND = sqlite(기본) | supabase
       문제가 생기면 값을 sqlite 로 돌리면 바로 로컬 파일을 읽는다
     · 조회 SQL 은 SQLite 문법 그대로 쓴다. Postgres 로 보낼 때 여기서 문법만 바꾼다 (translate)
     · 표·열 이름은 두 쪽이 같다 (scripts/office/deploy/mirror_to_supabase.py)
     · 접속 정보와 스키마 이름은 remoteConfig.ts 에서만 읽는다. 값은 로그에 남기지 않는다
   ========================================================================== */
import { createRequire } from 'node:module';
import { remoteConfig } from './remoteConfig.ts';
import { SUPABASE_CA } from './supabaseCa.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
const require = createRequire(import.meta.url);

export interface RunResult { changes: number; lastInsertRowid: number }
export interface Stmt {
  all(...params: unknown[]): Promise<any[]>;
  get(...params: unknown[]): Promise<any>;
  run(...params: unknown[]): Promise<RunResult>;
}
export interface Db {
  kind: 'sqlite' | 'pg';
  prepare(sql: string): Stmt;
  /** 표 만들기 같은 준비용 SQL. Postgres 쪽은 이관 스크립트가 표를 만들어 두므로 아무것도 하지 않는다 */
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
}

export const backend = (): 'sqlite' | 'pg' => (process.env.OFFICE_DB_BACKEND === 'supabase' ? 'pg' : 'sqlite');

/* ── SQLite: better-sqlite3 를 같은 모양으로 감싼다 ───────────────────────── */
export function wrapSqlite(raw: any): Db {
  const db: Db = {
    kind: 'sqlite',
    prepare(sql) {
      const st = raw.prepare(sql);
      return {
        all: async (...p) => st.all(...p),
        get: async (...p) => st.get(...p),
        run: async (...p) => { const r = st.run(...p); return { changes: r.changes, lastInsertRowid: Number(r.lastInsertRowid) }; },
      };
    },
    exec: async (sql) => { raw.exec(sql); },
    async transaction(fn) {
      raw.exec('BEGIN');
      try { const v = await fn(db); raw.exec('COMMIT'); return v; } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
  return db;
}

/* ── Postgres ────────────────────────────────────────────────────────────── */
const cache = new Map<string, string>();
/** 작은따옴표 문자열 밖에서만 바꾼다 */
function outsideStrings(sql: string, f: (code: string) => string): string {
  return sql.split(/('(?:[^']|'')*')/).map((part, i) => (i % 2 ? part : f(part))).join('');
}
/** SQLite 문법 → Postgres 문법 */
export function translate(sql: string): string {
  const hit = cache.get(sql);
  if (hit) return hit;
  let n = 0;
  const ignore = /\bINSERT OR IGNORE INTO\b/i.test(sql);
  let out = sql
    .replace(/sqlite_master WHERE type='table' AND name/g, 'information_schema.tables WHERE table_schema=current_schema() AND table_name')
    .replace(/\bINSERT OR IGNORE INTO\b/gi, 'INSERT INTO');
  // 지도 범위 조건(queries.ts BBOX_SQL): 건물이 15만 곳이라 상자 겹침 연산과 GiST 인덱스(building_rtree_g)로 찾는다. 물음표 순서는 그대로다
  out = out.split('r.max_lng>=? AND r.max_lat>=? AND r.min_lng<=? AND r.min_lat<=?')
    .join('box(point(r.min_lng,r.min_lat),point(r.max_lng,r.max_lat)) && box(point(?,?),point(?,?))');
  out = outsideStrings(out, (code) => code
    .replace(/\bIS NOT \?/gi, 'IS DISTINCT FROM ?')         // SQLite 의 값 비교용 IS / IS NOT
    .replace(/\bIS \?/gi, 'IS NOT DISTINCT FROM ?')
    .replace(/\?/g, () => `$${++n}`)
    .replace(/\bGROUP_CONCAT\(/gi, 'string_agg(')
    .replace(/\bfull\b/g, '"full"')                         // public_rent 의 열 이름. Postgres 예약어라 따옴표가 필요하다
    .replace(/\bDESC\b(?!\s+NULLS)/gi, 'DESC NULLS LAST')   // SQLite 는 NULL 을 가장 작은 값으로 본다
    .replace(/\bASC\b(?!\s+NULLS)/gi, 'ASC NULLS FIRST'));
  if (ignore) out += ' ON CONFLICT DO NOTHING';
  if (/^\s*INSERT\b/i.test(out) && !/\bRETURNING\b/i.test(out)) out += ' RETURNING *';
  cache.set(sql, out);
  return out;
}

// 연결 풀은 프로세스에 하나만 둔다. Next 는 서버 시작 코드(instrumentation)와 경로 코드를 따로 묶어서,
// 모듈 변수에 두면 미리 맺은 연결을 요청이 쓰지 못하고 풀이 둘이 된다. 그래서 globalThis 에 둔다
const G = globalThis as unknown as { __officePgPool?: any };
function pool(): any {
  if (G.__officePgPool) return G.__officePgPool;
  const pg = require('pg');
  pg.types.setTypeParser(20, (v: string) => Number(v));     // bigint: 금액은 2^53 안이라 숫자로 받는다
  pg.types.setTypeParser(1700, (v: string) => Number(v));   // numeric (AVG 등)
  const cfg = remoteConfig();
  // 비밀번호에 @ : / 같은 글자가 있어도 되게 마지막 @ 를 기준으로 직접 나눈다
  const m = /^postgres(?:ql)?:\/\/([^:/@]+):([\s\S]*)@([^@/:]+):(\d+)\/([^?]*)/.exec(cfg.dbUrl);
  if (!m) throw new Error('SUPABASE_DB_URL 형식이 맞지 않아요');
  let password = m[2]!;
  try { password = decodeURIComponent(password); } catch { /* 인코딩되지 않은 값 그대로 */ }
  const _pool = new pg.Pool({
    host: m[3], port: Number(m[4]), user: m[1], password, database: m[5] || 'postgres',
    // 서버 인증서를 Supabase 루트 인증서로 검증하고 호스트 이름도 맞춰 본다 (sslmode=verify-full)
    ssl: cfg.sslVerify ? { ca: SUPABASE_CA, rejectUnauthorized: true } : { rejectUnauthorized: false },
    max: Number(process.env.OFFICE_PG_POOL_MAX || 8),        // Nano 는 연결 풀이 15개. 수집기 몫을 남기고 8개까지 (실측: 5개보다 10개가 동시 요청에 빠르다)
    // 새 연결을 맺는 데 0.3~0.5초가 걸려, 쉬는 연결을 5분 동안 남겨 둔다 (금방 끊으면 다음 요청이 그만큼 느려진다)
    idleTimeoutMillis: 300_000, connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000, application_name: 'office-web',
    options: `-c search_path=${cfg.schema}`,
  });
  _pool.on('error', () => { /* 끊긴 유휴 연결은 풀이 다시 만든다 */ });
  G.__officePgPool = _pool;
  return _pool;
}

type Query = (text: string, values: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>;
function pgDb(q: Query, top: boolean): Db {
  const db: Db = {
    kind: 'pg',
    prepare(sql) {
      const text = translate(sql);
      return {
        all: async (...p) => (await q(text, p)).rows,
        get: async (...p) => (await q(text, p)).rows[0],
        run: async (...p) => { const r = await q(text, p); return { changes: r.rowCount ?? 0, lastInsertRowid: Number(r.rows[0]?.id ?? 0) }; },
      };
    },
    exec: async () => { /* 표는 이관 스크립트가 만든다 */ },
    async transaction(fn) {
      if (!top) return fn(db);
      const c = await pool().connect();
      try {
        await c.query('BEGIN');
        const v = await fn(pgDb((t, v2) => c.query(t, v2), false));
        await c.query('COMMIT');
        return v;
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {});
        throw e;
      } finally { c.release(); }
    },
  };
  return db;
}
/** 서버가 뜰 때 연결을 미리 맺어 둔다 (instrumentation.ts). 첫 요청이 연결 맺기를 기다리지 않게 한다. 실패해도 조용히 넘어간다 */
export async function warmPg(n: number): Promise<number> {
  if (backend() !== 'pg' || n <= 0) return 0;
  const rs = await Promise.allSettled(Array.from({ length: n }, () => pool().query('SELECT 1')));
  return rs.filter((r) => r.status === 'fulfilled').length;
}

let _pg: Db | null = null;
export function getPgDb(): Db {
  return (_pg ??= pgDb((t, v) => pool().query(t, v), true));
}
