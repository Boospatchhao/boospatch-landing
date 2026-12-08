/* 주변 상권 조회 (기획서 12-3 ~ 12-5, 12-9) — 임시 DB 로. 자료 없음 처리를 본다 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { queryArea } from './queries_area.ts';

const Database = createRequire(import.meta.url)('better-sqlite3');
let db;
const NOFIN = { available: false, securities: null, banks: null };

before(async () => {
  db = new Database(':memory:');
  db.exec(`
    CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE building(id INTEGER PRIMARY KEY, lat REAL, lng REAL);
    CREATE TABLE area_ingest_log(dataset TEXT, period TEXT, rows INTEGER, source_total INTEGER, fetched_at TEXT);
    CREATE TABLE trade_area(code TEXT PRIMARY KEY, name TEXT, kind TEXT, lat REAL, lng REAL, area_m2 REAL, radius_m REAL, gu_code TEXT, adong_code TEXT, adong_name TEXT);
    CREATE TABLE trade_area_store(code TEXT, quarter TEXT, ind_code TEXT, ind_name TEXT, stores INTEGER, open_n INTEGER, close_n INTEGER);
    CREATE TABLE trade_area_sales(code TEXT, quarter TEXT, ind_code TEXT, ind_name TEXT, amount INTEGER, cnt INTEGER, weekday INTEGER, weekend INTEGER,
      t00 INTEGER, t06 INTEGER, t11 INTEGER, t14 INTEGER, t17 INTEGER, t21 INTEGER, male INTEGER, female INTEGER,
      a10 INTEGER, a20 INTEGER, a30 INTEGER, a40 INTEGER, a50 INTEGER, a60 INTEGER);
    CREATE TABLE trade_area_pop(code TEXT, quarter TEXT, flpop INTEGER, flpop_json TEXT, workers INTEGER, workers_json TEXT, income INTEGER, change_ix TEXT, change_name TEXT);
    CREATE TABLE living_grid_w(cell TEXT, week TEXT, daytype TEXT, hour INTEGER, pop_sum REAL, days INTEGER);
    CREATE TABLE living_dong_w(adong_code TEXT, week TEXT, daytype TEXT, hour INTEGER, pop_sum REAL, days INTEGER, ages_json TEXT);
    CREATE TABLE subway_station(name TEXT PRIMARY KEY, lines TEXT, lat REAL, lng REAL);
    CREATE TABLE subway_stat(name TEXT PRIMARY KEY, period TEXT, daily_avg REAL, weekday_avg REAL, weekend_avg REAL, am_ride REAL, am_alight REAL,
      pm_ride REAL, pm_alight REAL, hourly_ym TEXT, monthly_json TEXT, yoy REAL);
    CREATE TABLE building_area_link(building_id INTEGER PRIMARY KEY, trade_code TEXT, trade_basis TEXT, trade_dist_m REAL, cell TEXT, cells_json TEXT, adong_code TEXT, stations_json TEXT);
    CREATE TABLE area_percentile(target TEXT, key TEXT, metric TEXT, period TEXT, value REAL, top_pct REAL);
  `);
  db.prepare("INSERT INTO meta VALUES('area_built_at', '\"2026-12-07\"')").run();
  for (const id of [1, 2, 3]) db.prepare('INSERT INTO building VALUES(?, 37.5, 127.036)').run(id);
  db.prepare("INSERT INTO trade_area VALUES('T1','역삼역','발달상권',37.5,127.036,100000,178,'11680','11680640','역삼1동')").run();
  const st = db.prepare('INSERT INTO trade_area_store VALUES(?,?,?,?,?,?,?)');
  const sa = db.prepare('INSERT INTO trade_area_sales VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const inds = [['CS100001', '한식음식점', 60, 6_000], ['CS100010', '커피-음료', 20, 1_200], ['CS200006', '일반의원', 10, 2_400],
    ['CS300002', '편의점', 8, 900], ['CS100009', '호프-간이주점', 2, 300], ['CS200001', '일반교습학원', 2, 100]];
  for (const [code, name, n, amt] of inds) {
    st.run('T1', '20262', code, name, n, Math.round(n * 0.05), Math.round(n * 0.1));
    const a = amt * 1_000_000;
    sa.run('T1', '20262', code, name, a, 1000, a * 0.75, a * 0.25, 0, a * 0.1, a * 0.4, a * 0.2, a * 0.25, a * 0.05, a * 0.5, a * 0.5, 0, a * 0.1, a * 0.3, a * 0.3, a * 0.2, a * 0.1);
    sa.run('T1', '20252', code, name, a / 1.1, 900, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  }
  db.prepare("INSERT INTO trade_area_pop VALUES('T1','20262',900000,'{}',42000,'{\"quarter\":\"20251\"}',NULL,'HL','상권확장')").run();
  db.prepare("INSERT INTO area_percentile VALUES('trade','T1','workers','20262',42000,4), ('trade','T1','sales','20262',1,8), ('station','역삼','daily','20261203',98000,6)").run();
  const cells = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'];
  const dong = db.prepare('INSERT INTO living_dong_w VALUES(?,?,?,?,?,?,?)');
  const ages = JSON.stringify({ u20: 5, a20: 15, a30: 30, a40: 28, a50: 12, a60: 10 });
  for (let h = 0; h < 24; h++) {
    const day = h >= 9 && h <= 18;
    // 4주에 나눠 담는다. 5주 전 자료는 창 밖이라 결과에 들어가면 안 된다
    for (const w of ['20261109', '20261116', '20261123', '20261130']) {
      dong.run('D1', w, 'wd', h, (day ? 32000 : 10000) * 5, 5, ages);
      dong.run('D1', w, 'we', h, (day ? 16000 : 9000) * 2, 2, ages);
    }
    dong.run('D1', '20261102', 'wd', h, 999999 * 5, 5, ages);
    for (const c of cells) db.prepare('INSERT INTO living_grid_w VALUES(?,?,?,?,?,?)').run(c, '20261130', 'wd', h, (day ? 1400 : 400) * 2, 2);
  }
  db.prepare("INSERT INTO subway_station VALUES('역삼','[\"2호선\"]',37.5006,127.0364)").run();
  db.prepare(`INSERT INTO subway_stat VALUES('역삼','20261104~20261203',98000,110000,45000,7600,31000,28000,10000,'202611',
    '[{"ym":"202512","avg":95000},{"ym":"202611","avg":98000}]',0.0316)`).run();
  db.prepare("INSERT INTO area_ingest_log VALUES('living_dong','20261101',1,1,''), ('living_dong','20261203',1,1,''), ('living_grid','20261203',1,1,'')").run();
  const link = db.prepare('INSERT INTO building_area_link VALUES(?,?,?,?,?,?,?,?)');
  link.run(1, 'T1', 'in', 0, 'c4', JSON.stringify(cells), 'D1', JSON.stringify([{ name: '역삼', dist: 280 }]));
  link.run(2, null, null, null, 'zz', JSON.stringify(['zz']), null, JSON.stringify([{ name: '없는역', dist: 900 }]));
});

test('상권 구조: 점포, 업종 구성, 점포당 추정 매출, 전년 같은 분기 대비', async () => {
  const t = (await queryArea(db, 1, NOFIN)).trade;
  assert.equal(t.name, '역삼역'); assert.equal(t.quarter, '20262'); assert.equal(t.basis, 'in');
  assert.equal(t.stores, 102);
  assert.equal(t.salesMonthly, Math.round(10_900_000_000 / 3));
  assert.ok(Math.abs(t.salesYoy - 0.1) < 1e-6);
  assert.deepEqual(t.mix.map((m) => m.name), ['한식음식점', '커피-음료', '일반의원', '편의점', '호프-간이주점', '그 외']);
  assert.ok(Math.abs(t.mix[0].share - 60 / 102) < 1e-9);
  assert.equal(t.rows[0].perStore, Math.round(6_000_000_000 / 60 / 3));
  assert.equal(t.changeName, '상권확장');
  assert.equal(t.workers, 42000); assert.equal(t.workersTopPct, 4); assert.equal(t.workersQuarter, '20251');
  assert.ok(Math.abs(t.foodRetailShare - 90 / 102) < 1e-9);
  assert.equal(t.peakSlot.label, '11~14시'); assert.ok(Math.abs(t.peakSlot.share - 0.4) < 1e-9);
  assert.ok(Math.abs(t.weekdayShare - 0.75) < 1e-9);
  assert.equal(t.ages.label, '30~40대');
});
test('점포 수가 3개 미만인 업종은 점포당 평균 매출을 보여주지 않는다', async () => {
  const t = (await queryArea(db, 1, NOFIN)).trade;
  assert.equal(t.rows.find((r) => r.name === '호프-간이주점').perStore, null);
});
test('유동인구: 격자는 평일·주말이 모두 쌓였을 때만. 그 전에는 행정동 단위', async () => {
  const l = (await queryArea(db, 1, NOFIN)).living;
  assert.equal(l.scope, 'dong');
  assert.equal(l.weekday[14], 32000); assert.equal(l.weekend[14], 16000);
  assert.equal(l.dayNight, 3.2); assert.equal(l.weekdayWeekend, 2);
  assert.deepEqual(l.days, { wd: 20, we: 8 });   // 최근 4주만 (5주 전 자료 제외)
  assert.equal(l.ages.label, '30~40대'); assert.equal(l.ages.share, 0.58);
  assert.equal(l.period, '20261203~20261203');
  for (let h = 0; h < 24; h++) for (let i = 0; i < 9; i++) db.prepare('INSERT INTO living_grid_w VALUES(?,?,?,?,?,?)').run(`c${i}`, '20261130', 'we', h, 300, 1);
  const g = (await queryArea(db, 1, NOFIN)).living;
  assert.equal(g.scope, 'grid');
  assert.equal(g.weekday[14], 1400 * 9); assert.equal(g.weekend[14], 300 * 9);
  assert.equal(g.dayNight, 3.5);
});
test('지하철: 일평균, 서울 내 위치, 출근 시간 하차 ÷ 승차, 추이', async () => {
  const s = (await queryArea(db, 1, NOFIN)).subway;
  assert.equal(s.hourlyYm, '202611');
  const st = s.stations[0];
  assert.equal(st.name, '역삼역'); assert.equal(st.distM, 280); assert.equal(st.within, true);
  assert.equal(st.dailyAvg, 98000); assert.equal(st.topPct, 6);
  assert.ok(Math.abs(st.amRatio - 31000 / 7600) < 1e-9);
  assert.equal(st.pmRatio, 2.8);
  assert.ok(Math.abs(st.weekdayWeekend - 110000 / 45000) < 1e-9);
  assert.equal(st.series.length, 2);
});
test('결론: 금융 지점 자료와 소득 자료가 없으면 분모에서 빠진다', async () => {
  const c = (await queryArea(db, 1, NOFIN)).conclusion;
  assert.equal(c.type, 'office');
  assert.equal(c.met, 3); assert.equal(c.total, 3);
  const withFin = (await queryArea(db, 1, { available: true, securities: 3, banks: 11 })).conclusion;
  assert.equal(withFin.met, 4); assert.equal(withFin.total, 4); assert.equal(withFin.bonus, true);
});
test('자료가 없는 건물: 영역은 null, 숫자를 지어내지 않는다', async () => {
  const a = (await queryArea(db, 2, NOFIN));
  assert.equal(a.trade, null); assert.equal(a.living, null);
  assert.equal(a.subway.stations[0].dailyAvg, null); assert.equal(a.subway.stations[0].within, false);
  assert.equal(a.conclusion.type, null);
  assert.deepEqual(a.conclusion.conditions.map((x) => x.state), ['na', 'na', 'na', 'unmet', 'na']);
  const none = (await queryArea(db, 3, NOFIN));
  assert.equal(none.trade, null); assert.deepEqual(none.subway.stations, []); assert.equal(none.conclusion.total, 0);
  assert.equal((await queryArea(db, 999, NOFIN)), null);
});

test('유동인구 지도 격자: 범위 안 격자의 시각별 인구와 서울 상업지 1칸 평균 (기획서 12-13)', async () => {
  const { queryPopulationGrid } = await import('./queries_area.ts');
  const g = new Database(':memory:');
  g.exec(`
    CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE area_ingest_log(dataset TEXT, period TEXT, rows INTEGER, source_total INTEGER, fetched_at TEXT);
    CREATE TABLE grid_geo(cell TEXT PRIMARY KEY, s REAL, w REAL, n REAL, e REAL, poly TEXT);
    CREATE TABLE living_cell(cell TEXT, daytype TEXT, hour INTEGER, pop REAL, pop9 REAL);
    CREATE TABLE living_ref(scope TEXT, daytype TEXT, hour INTEGER, avg REAL, n INTEGER, q_json TEXT);
  `);
  // 격자가 아직 없으면 빈 결과
  assert.deepEqual((await queryPopulationGrid(g, { swLat: 37.49, swLng: 127.02, neLat: 37.51, neLng: 127.05 }, 'wd')).cells, []);
  const poly = JSON.stringify([[127.03, 37.5], [127.033, 37.5], [127.033, 37.502], [127.03, 37.502]]);
  g.prepare('INSERT INTO grid_geo VALUES(?,?,?,?,?,?)').run('A', 37.5, 127.03, 37.502, 127.033, poly);
  g.prepare('INSERT INTO grid_geo VALUES(?,?,?,?,?,?)').run('FAR', 37.6, 127.1, 37.602, 127.103, poly);
  g.prepare('INSERT INTO grid_geo VALUES(?,?,?,?,?,?)').run('EMPTY', 37.5, 127.035, 37.502, 127.038, poly);
  for (let h = 0; h < 24; h++) {
    g.prepare('INSERT INTO living_cell VALUES(?,?,?,?,?)').run('A', 'wd', h, 1000 + h, 9000);
    g.prepare('INSERT INTO living_cell VALUES(?,?,?,?,?)').run('FAR', 'wd', h, 5, 50);
    for (const dt of ['wd', 'we']) g.prepare('INSERT INTO living_ref VALUES(?,?,?,?,?,?)').run('seoul1', dt, h, 400, 10, JSON.stringify([0, 100, 1000]));
  }
  g.prepare("INSERT INTO meta VALUES('living_ref_weeks', '[\"20261130\",\"20261109\"]')").run();
  g.prepare("INSERT INTO area_ingest_log VALUES('living_grid','20261110',1,1,''), ('living_grid','20261203',1,1,'')").run();
  const r = (await queryPopulationGrid(g, { swLat: 37.49, swLng: 127.02, neLat: 37.51, neLng: 127.05 }, 'wd'));
  assert.deepEqual(r.cells.map((c) => c.id), ['A']);           // 범위 밖, 자료 없는 격자는 빠진다
  assert.equal(r.cells[0].pop[14], 1014);
  assert.equal(r.seoul[14], 400);
  assert.deepEqual(r.seoulQ[14], [0, 100, 1000]);
  assert.equal(r.period, '20261110~20261203');
});

test('유동인구 상권 영역 (캔버스 C-21): 1ha당 인구, 배수, 상위 %, 낮 평균, 상권 안 실거래 건물 수', async () => {
  const { queryPopulationTrades } = await import('./queries_area.ts');
  const g = new Database(':memory:');
  g.exec(`
    CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE area_ingest_log(dataset TEXT, period TEXT, rows INTEGER, source_total INTEGER, fetched_at TEXT);
    CREATE TABLE living_ref(scope TEXT, daytype TEXT, hour INTEGER, avg REAL, n INTEGER, q_json TEXT);
    CREATE TABLE trade_area_geom(code TEXT PRIMARY KEY, name TEXT, kind TEXT, poly TEXT, label_lat REAL, label_lng REAL, area_m2 REAL, s REAL, w REAL, n REAL, e REAL);
    CREATE TABLE trade_living(code TEXT, daytype TEXT, hour INTEGER, per_ha REAL, multiple REAL, top_pct REAL);
    CREATE TABLE building(id INTEGER PRIMARY KEY, kind TEXT, last_deal_amount INTEGER);
    CREATE TABLE building_trade(building_id INTEGER PRIMARY KEY, code TEXT);
  `);
  const poly = JSON.stringify([[[127.03, 37.5], [127.035, 37.5], [127.035, 37.503], [127.03, 37.5]]]);
  g.prepare('INSERT INTO trade_area_geom VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('T1', '역삼역', '발달상권', poly, 37.501, 127.032, 200000, 37.5, 127.03, 37.503, 127.035);
  g.prepare('INSERT INTO trade_area_geom VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('FAR', '먼 상권', '골목상권', poly, 37.6, 127.1, 100000, 37.6, 127.1, 37.601, 127.101);
  for (let h = 0; h < 24; h++) {
    for (const dt of ['wd', 'we']) g.prepare('INSERT INTO living_ref VALUES(?,?,?,?,?,?)').run('seoul1', dt, h, 625, 10, null);   // 1칸 625명 = 1ha당 100명
    g.prepare('INSERT INTO trade_living VALUES(?,?,?,?,?,?)').run('T1', 'wd', h, 260, 2.6, 9);
    g.prepare('INSERT INTO trade_living VALUES(?,?,?,?,?,?)').run('T1', 'we', h, 130, 1.3, 20);
  }
  g.prepare("INSERT INTO building VALUES(1,'nls',1000), (2,'office',NULL), (3,'land',500)").run();
  g.prepare("INSERT INTO building_trade VALUES(1,'T1'), (2,'T1'), (3,'T1')").run();
  const r = (await queryPopulationTrades(g, { swLat: 37.49, swLng: 127.02, neLat: 37.51, neLng: 127.05 }, 'wd'));
  assert.deepEqual(r.trades.map((t) => t.code), ['T1']);          // 범위 밖 상권은 빠진다
  const t = r.trades[0];
  assert.equal(t.mult[14], 2.6); assert.equal(t.perHa[14], 260); assert.equal(t.top[14], 9);
  assert.equal(r.seoulPerHa[14], 100);                               // 서울 상업지 평균 1ha당 = 1칸 평균 ÷ 6.25ha
  assert.equal(t.dayMean, 260); assert.equal(t.otherDayMean, 130);   // 주말 대비 2배
  assert.equal(t.buildings, 2);                                      // 실거래가 있는 건물만
  assert.deepEqual(t.label, [37.501, 127.032]);
});

test('미리 계산한 요약 표: 나눠 저장한 것을 읽어도 바로 계산한 것과 같다 (열 순서까지)', async () => {
  const { computeArea, packArea, SUMMARY_DDL, SUMMARY_TABLE } = await import('./queries_area.ts');
  const FIN = { available: true, securities: 3, banks: 11 };
  const live = {};
  for (const id of [1, 2, 3]) live[id] = JSON.stringify(await queryArea(db, id, FIN));
  // 같은 내용의 DB 를 새로 열어(표가 있는지 확인한 결과가 남지 않게) 요약 표를 채운다
  const raw2 = new Database(':memory:');
  raw2.exec(SUMMARY_DDL);
  const pieces = new Map();
  let n = 0;
  const put = (json) => { for (const [k, v] of pieces) if (v === json) return k; const k = `h${++n}`; pieces.set(k, json); return k; };
  const ins = raw2.prepare(`INSERT INTO ${SUMMARY_TABLE} VALUES(?, ?)`);
  for (const id of [1, 2, 3]) {
    const { row, global } = packArea(await computeArea(db, id), put);
    if (global) ins.run('g0', global);
    ins.run(`b${id}`, JSON.stringify(row));
  }
  for (const [k, v] of pieces) ins.run(k, v);
  // 요약 표만 있는 DB: 다른 표를 읽으면 오류가 나므로, 통과하면 요약 표만 읽은 것이다
  const { wrapSqlite } = await import('./dbx.ts');
  const only = wrapSqlite(raw2);
  for (const id of [1, 2, 3]) assert.equal(JSON.stringify(await queryArea(only, id, FIN)), live[id]);
});

test('Supabase 루트 인증서: 화면용 상수와 스크립트용 파일이 같다', async () => {
  const { readFileSync } = await import('node:fs');
  const { SUPABASE_CA } = await import('./supabaseCa.ts');
  assert.equal(SUPABASE_CA.trim(), readFileSync('scripts/office/deploy/supabase-ca-2021.crt', 'ascii').trim());
});

test('요약 표는 있는데 그 건물 행이 없으면 바로 계산하지 않고 pending 으로 내려준다', async () => {
  const { SUMMARY_DDL } = await import('./queries_area.ts');
  const { wrapSqlite } = await import('./dbx.ts');
  const raw3 = new Database(':memory:');
  raw3.exec(`CREATE TABLE building(id INTEGER PRIMARY KEY, lat REAL, lng REAL); INSERT INTO building VALUES(7, 37.5, 127.0); ${SUMMARY_DDL}`);
  const a = await queryArea(wrapSqlite(raw3), 7, { available: true, securities: 3, banks: 11 });
  assert.equal(a.pending, true); assert.equal(a.trade, null); assert.equal(a.living, null); assert.deepEqual(a.subway.stations, []);
  assert.equal(a.finance.banks, 11);
  assert.equal(await queryArea(wrapSqlite(raw3), 8, { available: false, securities: null, banks: null }), null);   // 없는 건물
});
