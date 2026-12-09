/* 주변 상권 요약을 건물마다 미리 계산해 building_area_summary 표에 넣는다 (2026-12-08 대표 지시)

     node scripts/office/build_area_summary.mjs            # 수집 결과가 바뀌었을 때만 다시 계산
     node scripts/office/build_area_summary.mjs --force    # 무조건 다시
     node scripts/office/build_area_summary.mjs --verify 200   # 저장한 값과 바로 계산한 값이 같은지 200곳 확인 (쓰지 않는다)

   · 계산은 화면이 쓰던 함수 그대로다 (app/office/_data/queries_area.ts 의 computeArea). 숫자를 따로 만들지 않는다
   · 화면(GET /buildings/{id}/area)은 이 표 한 번만 읽는다. 금융 지점 수와 입지 결론은 요청 때 붙인다
   · 같은 상권·역·격자 값은 한 번만 저장한다 (건물 행은 그 열쇠만 갖는다). 표 모양은 queries_area.ts 의 설명 참고
   · 매일 수집 끝(run_daily.py)에서 build_area 다음에 돈다. Supabase 로는 mirror_to_supabase 가 같이 올린다 */
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { computeArea, packArea, queryArea, SUMMARY_DDL, SUMMARY_TABLE } from '../../app/office/_data/queries_area.ts';
import { wrapSqlite } from '../../app/office/_data/dbx.ts';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const args = process.argv.slice(2);
const force = args.includes('--force');
const verifyN = args.includes('--verify') ? Number(args[args.indexOf('--verify') + 1] || 100) : 0;
const path = join(process.cwd(), 'data', 'office', process.env.OFFICE_DB_FILE || 'office.db');
if (!existsSync(path)) { console.error('office.db 가 없어요'); process.exit(1); }

const raw = new Database(path, verifyN ? { readonly: true } : {});
raw.pragma('busy_timeout = 30000');
const db = wrapSqlite(raw);
const ids = raw.prepare('SELECT id FROM building ORDER BY id').all().map((r) => r.id);

if (verifyN) {
  const NOFIN = { available: false, securities: null, banks: null, savings: null, coops: null };
  let bad = 0;
  const step = Math.max(1, Math.floor(ids.length / verifyN));
  let n = 0;
  for (let i = 0; i < ids.length; i += step) {
    const saved = JSON.stringify(await queryArea(db, ids[i], NOFIN));
    const core = await computeArea(db, ids[i]);
    // 요약 표가 없는 DB 처럼 보이게 해서 바로 계산하는 길로 보낸다 (표가 있는지 묻는 조회도 '없음'으로 답한다)
    const none = { all: async () => [], get: async () => undefined };
    const noSummary = { ...db, prepare: (sql) => { const st = db.prepare(sql); return sql.includes(SUMMARY_TABLE) ? none : { ...st, get: async (...p) => (p.includes(SUMMARY_TABLE) ? undefined : st.get(...p)), all: async (...p) => (p.includes(SUMMARY_TABLE) ? [] : st.all(...p)) }; } };
    const live = JSON.stringify(await queryArea(noSummary, ids[i], NOFIN));
    if (live.includes('"pending":true')) { console.error('확인 도구가 바로 계산하는 길로 가지 못했어요'); process.exit(2); }
    n += 1;
    if (!core || saved !== live) { bad += 1; if (bad <= 5) console.log('  다름: 건물', ids[i]); }
  }
  console.log(`확인 ${n}곳 · 다른 곳 ${bad}`);
  process.exit(bad ? 1 : 0);
}

const metaGet = (k) => { const r = raw.prepare('SELECT value FROM meta WHERE key=?').get(k); return r ? JSON.parse(r.value) : null; };
const count = (t) => { try { return raw.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n; } catch { return 0; } };
// 입력이 바뀌었는지: 주변 상권 집계 시각, 건물 수, 연결 수
const sig = JSON.stringify([metaGet('area_built_at'), ids.length, count('building_area_link'), metaGet('living_ref_weeks')]);
if (!force && metaGet('area_summary_sig') === sig && count(SUMMARY_TABLE) > ids.length) {
  console.log('주변 상권 요약: 수집 결과가 그대로라 다시 계산하지 않아요');
  process.exit(0);
}

const t0 = Date.now();
// 같은 상권·격자·역을 쓰는 건물이 많아 같은 조회가 되풀이된다. 건물마다 다른 조회만 빼고 결과를 기억해 둔다
// (건물 15만 곳을 하나씩 40여 번 조회하면 1시간이 넘는다). 기억한 값은 읽기만 한다 — 저장 뒤 --verify 로 확인한다
const PER_BUILDING = /building_area_link|FROM building WHERE id|building_trade WHERE building_id/;
const stmts = new Map(), memo = new Map();
const fast = {
  ...db,
  prepare(sql) {
    let st = stmts.get(sql);
    if (!st) { st = db.prepare(sql); stmts.set(sql, st); }
    if (PER_BUILDING.test(sql)) return st;
    const via = (kind) => async (...p) => {
      const k = kind + sql + '' + JSON.stringify(p);
      if (memo.has(k)) return memo.get(k);
      const v = await st[kind](...p);
      memo.set(k, v);
      return v;
    };
    return { all: via('all'), get: via('get'), run: st.run };
  },
};
const pieces = new Map();   // 열쇠 → 조각 JSON
// 조각 열쇠는 짧은 일련번호 (h0, h1, …, 36진수). 표 전체를 한 번에 새로 쓰므로 실행마다 달라도 된다
const keyOf = new Map();   // 조각 JSON → 열쇠
const put = (json) => { let k = keyOf.get(json); if (!k) { k = 'h' + keyOf.size.toString(36); keyOf.set(json, k); pieces.set(k, json); } return k; };
const rows = [];
let globalJson = null;
for (const id of ids) {
  const core = await computeArea(fast, id);
  if (!core) continue;
  const { row, global } = packArea(core, put);
  if (rows.length % 20000 === 19999) console.log(`  … ${(rows.length + 1).toLocaleString()}곳 (${((Date.now() - t0) / 1000).toFixed(0)}초)`);
  if (global) {
    if (globalJson == null) globalJson = global;
    else if (globalJson !== global) { console.error('서울 기준값이 건물마다 달라요. 저장하지 않고 멈춰요 (건물', id, ')'); process.exit(1); }
  }
  rows.push([`b${id}`, JSON.stringify(row)]);
}
// 표 모양이 바뀌었으면(이전: building_id 열) 새로 만든다
if (!raw.prepare(`SELECT 1 FROM pragma_table_info('${SUMMARY_TABLE}') WHERE name='key'`).get()) raw.exec(`DROP TABLE ${SUMMARY_TABLE}`);
raw.exec(SUMMARY_DDL);
const ins = raw.prepare(`INSERT INTO ${SUMMARY_TABLE}(key, json) VALUES (?, ?)`);
raw.transaction(() => {
  raw.exec(`DELETE FROM ${SUMMARY_TABLE}`);
  if (globalJson) ins.run('g0', globalJson);
  for (const [k, j] of pieces) ins.run(k, j);
  for (const r of rows) ins.run(r[0], r[1]);
  raw.prepare('INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('area_summary_sig', JSON.stringify(sig));
})();
const bytes = rows.reduce((s, r) => s + r[1].length, 0) + [...pieces.values()].reduce((s, j) => s + j.length, 0);
console.log(`주변 상권 요약: 건물 ${rows.length.toLocaleString()}곳 · 같이 쓰는 조각 ${pieces.size.toLocaleString()}개 · 합계 ${(bytes / 1e6).toFixed(1)}MB · ${((Date.now() - t0) / 1000).toFixed(0)}초`);
