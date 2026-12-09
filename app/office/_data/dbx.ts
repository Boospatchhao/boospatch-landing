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
  // 연결만 맺어서는 부족하다. Postgres 는 연결마다 처음 쓰는 표의 정보를 읽어 오느라 첫 조회가 0.2~0.5초 느리다
  // (켠 직후 건물 수·상세·주변 상권 첫 응답이 0.4초대, 2026-12-09 실측). 연결마다 화면이 쓰는 표를 한 번씩 건드려 둔다.
  // 표가 아직 없으면(이관 전) 그 문장만 실패하고 넘어간다
  const each = async (i: number) => {
    const c = await pool().connect();
    try {
      for (const sql of [...WARM_SQL, ...(i === 0 ? WARM_ONCE : [])]) await c.query(sql).catch(() => {});
    } finally { c.release(); }
  };
  const rs = await Promise.allSettled(Array.from({ length: n }, (_, i) => each(i)));
  return rs.filter((r) => r.status === 'fulfilled').length;
}
const WARM_SQL = [
  "SELECT b.id FROM building b JOIN building_rtree r ON r.id=b.id WHERE box(point(r.min_lng,r.min_lat),point(r.max_lng,r.max_lat)) && box(point(127.02,37.49),point(127.04,37.51)) AND b.last_deal_amount IS NOT NULL ORDER BY b.last_deal_date DESC NULLS LAST LIMIT 20",
  "SELECT COUNT(*) FROM building b WHERE b.kind='office' AND (b.last_deal_amount IS NOT NULL OR b.reg=1)",
  "SELECT key FROM building_area_summary WHERE key IN ('g0','b1')",
  'SELECT code FROM area_stat LIMIT 1', 'SELECT id FROM deal WHERE building_id=1 LIMIT 1', 'SELECT 1 FROM building_estimate WHERE building_id=1',
  'SELECT 1 FROM building_floor WHERE building_id=1 LIMIT 1', 'SELECT 1 FROM building_tenant LIMIT 1', 'SELECT 1 FROM building_trade LIMIT 1',
  'SELECT 1 FROM public_rent LIMIT 1', 'SELECT 1 FROM public_rent_region LIMIT 1', 'SELECT 1 FROM rent_survey LIMIT 1', 'SELECT 1 FROM meta LIMIT 1',
  'SELECT 1 FROM trade_living LIMIT 1', 'SELECT 1 FROM trade_area_geom LIMIT 1', 'SELECT 1 FROM subway_station LIMIT 1',
  'SELECT 1 FROM rent_report LIMIT 1', 'SELECT 1 FROM survey_request LIMIT 1', 'SELECT 1 FROM building_photo LIMIT 1',
];
// 한 연결에서만: 표 전체를 읽는 조회(조건 없는 건물 수, 이름 검색)가 처음에 느리지 않게 표를 메모리에 올려 둔다
const WARM_ONCE = [
  'SELECT COUNT(*) FROM building b WHERE b.last_deal_amount IS NOT NULL OR b.reg=1',
  "SELECT COUNT(*) FROM building b WHERE b.jibun LIKE '%역삼%' OR b.name LIKE '%역삼%' OR b.road_addr LIKE '%역삼%'",
];

/** 진단용 (OFFICE_DB_SLOWLOG=1): 0.3초 넘게 걸린 조회를 서버 로그에 적는다. 연결을 기다린 시간과 조회 시간을 나눠 적고, 값은 적지 않는다 */
const slowLogged: Query = async (t, v) => {
  const p = pool(), t0 = Date.now();
  const c = await p.connect();
  const t1 = Date.now();
  try { return await c.query(t, v); } finally {
    c.release();
    const total = Date.now() - t0;
    if (total > 300) console.warn(`[office-db] ${total}ms (연결 대기 ${t1 - t0}ms, 조회 ${Date.now() - t1}ms, 풀 ${p.totalCount}개 중 쉬는 ${p.idleCount}, 기다리는 ${p.waitingCount}) ${t.replace(/\s+/g, ' ').slice(0, 90)}`);
  }
};
let _pg: Db | null = null;
export function getPgDb(): Db {
  return (_pg ??= pgDb(process.env.OFFICE_DB_SLOWLOG ? slowLogged : (t, v) => pool().query(t, v), true));
}
