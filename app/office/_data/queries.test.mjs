/* 조회 쿼리 — 실제 스키마의 임시 DB 로 (기획서 7-2). 서울 밖 조회와 빈 결과를 본다 */
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { filterWhere, parseBounds, queryAreas, queryCount, queryUnknown, queryDetail, queryList, queryPins, querySummary, searchBuildings } from './queries.ts';
import { DEFAULT_FILTER, cloneFilter } from '../_lib/filters.ts';
import { cleanDeviceId, insertRentReport, rateLimited, requestSurvey, surveyRequestCount, validateRentReport, _resetRateLimit } from './submissions.ts';

const Database = createRequire(import.meta.url)('better-sqlite3');
let db, userDb;
const today = new Date(2026, 11, 4);
const GANGNAM = { swLat: 37.49, swLng: 127.02, neLat: 37.51, neLng: 127.05 };
const BUSAN = { swLat: 35.1, swLng: 129.0, neLat: 35.2, neLng: 129.1 };
const sq = (lng, lat, d = 0.0001) => JSON.stringify([[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d]]);

before(async () => {
  db = new Database(':memory:');
  db.exec(`
    CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE deal(id INTEGER PRIMARY KEY, src TEXT, src_key TEXT, building_id INTEGER, match_note TEXT, gu_code TEXT, dong_code TEXT, dong_name TEXT,
      jibun_mask TEXT, bld_type TEXT, use_name TEXT, land_use TEXT, deal_ym INTEGER, deal_date TEXT, amount INTEGER, land_area REAL, bld_area REAL,
      build_year INTEGER, floor TEXT, deal_kind TEXT, is_share INTEGER DEFAULT 0, cancelled INTEGER DEFAULT 0, cancel_date TEXT, land_ppy INTEGER);
    CREATE TABLE building(id INTEGER PRIMARY KEY, pnu TEXT, jibun TEXT, jibun_addr TEXT, road_addr TEXT, name TEXT, gu_code TEXT, dong_code TEXT, dong_name TEXT,
      kind TEXT, land_area REAL, total_area REAL, zoning TEXT, main_use TEXT, floors_up INTEGER, floors_down INTEGER, approved_date TEXT, bcr REAL, far REAL,
      far_limit REAL, parking INTEGER, elevators INTEGER, road_side TEXT, road_class TEXT, violation INTEGER, lat REAL, lng REAL, polygon TEXT, photo_url TEXT,
      photo_date TEXT, land_price INTEGER, last_deal_amount INTEGER, last_deal_ym INTEGER, last_deal_date TEXT, last_deal_ppy INTEGER, has_rent INTEGER DEFAULT 0,
      reg INTEGER DEFAULT 0, light INTEGER DEFAULT 0, fa_b REAL, fa_1 REAL, fa_2 REAL, fa_3 REAL);
    CREATE VIRTUAL TABLE building_rtree USING rtree(id, min_lng, max_lng, min_lat, max_lat);
    CREATE TABLE building_floor(building_id INTEGER, floor_gb TEXT, floor_no INTEGER, floor_label TEXT, area REAL, use_name TEXT);
    CREATE TABLE rent_survey(id INTEGER PRIMARY KEY, building_id INTEGER, floor_band TEXT, area REAL, deposit INTEGER, rent INTEGER, fee INTEGER, rent_ppy INTEGER,
      basis TEXT, survey_date TEXT, method TEXT, contract_ym TEXT);
    CREATE TABLE building_estimate(building_id INTEGER PRIMARY KEY, estimate INTEGER, low INTEGER, high INTEGER, land_part INTEGER, bld_part INTEGER,
      base_date TEXT, error_rate REAL, sample_n INTEGER);
    CREATE TABLE area_stat(code TEXT PRIMARY KEY, level TEXT, name TEXT, gu_code TEXT, lat REAL, lng REAL, land_ppy INTEGER, deal_n INTEGER DEFAULT 0,
      rent1f_ppy INTEGER, survey_n INTEGER DEFAULT 0, vacancy REAL, vacancy_quarter TEXT, polygon TEXT, base_date TEXT);
    CREATE TABLE building_tenant(building_id INTEGER, floor TEXT, category TEXT, name TEXT);
  `);
  const area = db.prepare('INSERT INTO area_stat(code,level,name,gu_code,lat,lng,land_ppy,deal_n,polygon,base_date) VALUES(?,?,?,?,?,?,?,?,?,?)');
  area.run('11', 'seoul', '서울', '11', null, null, 89_400_000, 2146, null, '2026-12-04');
  area.run('11680', 'gu', '강남구', '11680', 37.5, 127.04, 150_000_000, 120, null, '2026-12-04');
  area.run('11650', 'gu', '서초구', '11650', 37.48, 127.01, null, 0, null, '2026-12-04');
  area.run('1168010100', 'dong', '역삼동', '11680', 37.5, 127.035, 119_000_000, 68, sq(127.035, 37.5, 0.02), '2026-12-03');
  const b = db.prepare(`INSERT INTO building(id,pnu,jibun,jibun_addr,road_addr,name,gu_code,dong_code,dong_name,kind,land_area,total_area,zoning,main_use,
    floors_up,floors_down,approved_date,bcr,far,far_limit,road_class,lat,lng,polygon,last_deal_amount,last_deal_ym,last_deal_date,last_deal_ppy)
    VALUES(?,?,?,?,?,?,'11680','1168010100','역삼동',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const rt = db.prepare('INSERT INTO building_rtree VALUES(?,?,?,?,?)');
  const add = (id, jibun, kind, landM2, amount, ym, date, lat, lng, zoning, road, approved) => {
    b.run(id, `p${id}`, jibun, `서울특별시 강남구 ${jibun}`, '서울특별시 강남구 테헤란로1길 20', id === 1 ? '에이빌딩' : null, kind, landM2, landM2 * 3, zoning,
      kind === 'land' ? '대' : '제2종근린생활시설', kind === 'land' ? null : 5, kind === 'land' ? null : 1, approved, 49.8, 254.1, 250, road, lat, lng,
      sq(lng, lat), amount, ym, date, amount ? Math.round(amount / (landM2 / 3.3058)) : null);
    rt.run(id, lng - 0.0001, lng + 0.0001, lat - 0.0001, lat + 0.0001);
  };
  add(1, '역삼동 836-37', 'nls', 247.3, 9_900_000_000, 202405, '2024-05-10', 37.5, 127.035, '제3종일반주거지역', 'back', '1990-06-15');
  add(2, '역삼동 818-1', 'office', 519.3, 19_000_000_000, 202610, '2026-10-02', 37.501, 127.036, '일반상업지역', 'main', '2003-04-01');
  add(3, '역삼동 830-22', 'mixed', 203.3, 8_800_000_000, 202606, '2026-06-20', 37.502, 127.034, '제2종일반주거지역', 'back', '2019-01-01');
  add(4, '역삼동 700', 'land', 180, 5_400_000_000, 202511, '2025-11-01', 37.499, 127.036, '제2종일반주거지역', 'back', null);
  add(5, '역삼동 900', 'other', 300, 7_000_000_000, 202601, '2026-01-01', 37.5005, 127.0355, '일반상업지역', 'main', '2000-01-01');
  add(6, '역삼동 901', 'nls', 300, null, null, null, 37.5006, 127.0356, '일반상업지역', 'main', '2000-01-01');
  // 대장 기준으로 넣은 건물 (실거래 없음, reg=1): 핀은 찍히고 가격은 없다
  add(7, '역삼동 902', 'nls', 300, null, null, null, 37.5007, 127.0357, null, null, '2000-01-01');
  add(8, '역삼동 903', 'other', 300, null, null, null, 37.5008, 127.0358, null, null, '2000-01-01');
  db.exec('UPDATE building SET reg=1, light=1 WHERE id IN (7,8)');
  const d = db.prepare(`INSERT INTO deal(src,src_key,building_id,gu_code,dong_code,dong_name,deal_ym,deal_date,amount,land_area,deal_kind,cancelled,land_ppy)
    VALUES('nrg',?,?,'11680','1168010100','역삼동',?,?,?,?,?,?,?)`);
  d.run('a', 1, 202405, '2024-05-10', 9_900_000_000, 247.3, '중개거래', 0, 132_000_000);
  d.run('b', 1, 202511, '2025-11-03', 10_100_000_000, 247.3, '중개거래', 1, 135_000_000);
  d.run('c', 1, 201703, '2017-03-02', 5_800_000_000, 247.3, '직거래', 0, 77_500_000);
  db.prepare('INSERT INTO building_estimate VALUES(1, 10500000000, 9700000000, 11300000000, 9600000000, 900000000, ?, 0.09, 12)').run('2026-12-04');
  for (const [gb, no] of [['B', 1], ['G', 1], ['G', 2], ['G', 3]]) db.prepare('INSERT INTO building_floor VALUES(1,?,?,?,100,?)').run(gb, no, `${no}층`, '제2종근린생활시설');
  db.prepare("INSERT INTO meta VALUES('base_date','\"2026-12-04\"'), ('matched_at','\"2026-12-02\"')").run();

  userDb = new Database(':memory:');
  userDb.exec(`CREATE TABLE rent_report(id INTEGER PRIMARY KEY AUTOINCREMENT, building_id INTEGER, floor_band TEXT, deposit INTEGER, rent INTEGER, fee INTEGER,
      contract_ym TEXT, status TEXT DEFAULT 'pending', created_at TEXT, device_id TEXT);
    CREATE TABLE survey_request(id INTEGER PRIMARY KEY AUTOINCREMENT, dong_code TEXT, requested_on TEXT, device_id TEXT, UNIQUE(dong_code, requested_on, device_id));`);
});

test('bbox 파싱', async () => {
  assert.deepEqual(parseBounds('127.02,37.49,127.05,37.51'), GANGNAM);
  assert.equal(parseBounds('1,2,3'), null);
  assert.equal(parseBounds('127.05,37.49,127.02,37.51'), null);
  assert.equal(parseBounds(null), null);
});
test('핀: 실거래가 있는 건물과 대장 기준 건물. 가격은 실거래가 있는 건물만', async () => {
  const r = (await queryPins(db, GANGNAM, DEFAULT_FILTER));
  assert.equal(r.outOfService, false);
  assert.deepEqual(r.pins.map((p) => p.id).sort(), [1, 2, 3, 4, 5, 7, 8]);
  const nd = r.pins.find((x) => x.id === 7);
  assert.equal(nd.amount, null); assert.equal(nd.ym, null); assert.equal(nd.ppy, null);
  // 실거래가 있는 건물이 앞에 온다 (핀이 잘릴 때 먼저 남는다)
  assert.deepEqual(r.pins.slice(-2).map((p) => p.id).sort(), [7, 8]);
  const p = r.pins.find((x) => x.id === 2);
  assert.equal(p.kind, 'office'); assert.equal(p.jibun, '역삼동 818-1'); assert.equal(p.amount, 19_000_000_000); assert.equal(p.ym, 202610); assert.equal(p.hasRent, false);
  assert.equal(p.polygon.length, 5);
});
test('서울 밖 범위는 빈 목록과 outOfService: true', async () => {
  assert.deepEqual((await queryPins(db, BUSAN, DEFAULT_FILTER)), { outOfService: true, pins: [], truncated: false, total: 0, surveyInView: false });
  assert.deepEqual((await queryList(db, BUSAN, DEFAULT_FILTER, null)), { outOfService: true, rows: [], nextCursor: null });
  assert.deepEqual((await queryAreas(db, 'dong', BUSAN)), { outOfService: true, areas: [] });
  assert.equal((await querySummary(db, 35.15, 129.05, 'parcel', today)).outOfService, true);
});
test('서울 안인데 건물이 없는 범위는 빈 결과', async () => {
  const empty = { swLat: 37.515, swLng: 127.02, neLat: 37.519, neLng: 127.03 };
  const r = (await queryPins(db, empty, DEFAULT_FILTER));
  assert.equal(r.outOfService, false); assert.deepEqual(r.pins, []);
  assert.deepEqual((await queryList(db, empty, DEFAULT_FILTER, null)).rows, []);
});
test('목록은 최근 거래순', async () => {
  const r = (await queryList(db, GANGNAM, DEFAULT_FILTER, null));
  assert.deepEqual(r.rows.map((x) => x.id), [2, 3, 5, 4, 1, 8, 7]);
  assert.equal(r.rows.at(-1).amount, null);
  assert.equal(r.rows[0].builtYear, 2003);
  assert.equal(r.nextCursor, null);
  assert.deepEqual((await queryList(db, GANGNAM, DEFAULT_FILTER, '2026-06-20_3')).rows.map((x) => x.id), [5, 4, 1, 8, 7]);
  assert.deepEqual((await queryList(db, GANGNAM, DEFAULT_FILTER, 'none_8')).rows.map((x) => x.id), [7]);
});
test('필터: 유형, 매매가, 대지면적, 준공연도, 도로, 용도지역, 구', async () => {
  const f = (patch) => Object.assign(cloneFilter(DEFAULT_FILTER), patch);
  assert.equal((await queryCount(db, DEFAULT_FILTER)), 7);
  assert.equal((await queryCount(db, f({ kinds: ['office', 'land'] }))), 2);
  assert.equal((await queryCount(db, f({ price: [90, 120] }))), 1);
  assert.equal((await queryCount(db, f({ price: [100, 500] }))), 1);
  assert.equal((await queryCount(db, f({ land: [0, 60] }))), 1);
  assert.equal((await queryCount(db, f({ road: ['main'] }))), 2);
  assert.equal((await queryCount(db, f({ zoning: ['r2'] }))), 2);
  assert.equal((await queryCount(db, f({ gu: ['11650'] }))), 0);
  assert.match(filterWhere(f({ age: 10 }), today).params.at(-1), /^2016-12-04$/);
  assert.equal((await queryPins(db, GANGNAM, f({ age: 10 }))).pins.length, 1);
  // 거래 시기 (기획서 3-3): 가장 최근 실거래가 N년 이내
  assert.match(filterWhere(f({ period: 3 }), today).params.at(-1), /^2023-12-04$/);
  assert.ok(filterWhere(f({ period: 1 }), today).sql.includes('b.last_deal_date >= ?'));
  // 지금 지도에 N개 건물: 잘리지 않았으면 핀 수와 같다
  const all = (await queryPins(db, GANGNAM, DEFAULT_FILTER));
  assert.equal(all.total, all.pins.length);
});
test('말풍선: 구는 25개 전부(좌표 있는 것), 동은 범위 안. 임대 조사가 없으면 null', async () => {
  const gu = (await queryAreas(db, 'gu', null)).areas;
  assert.equal(gu.length, 2);
  assert.equal(gu.find((a) => a.code === '11650').landPpy, null);
  const dong = (await queryAreas(db, 'dong', GANGNAM)).areas;
  assert.equal(dong.length, 1);
  assert.equal(dong[0].landPpy, 119_000_000); assert.equal(dong[0].rent1fPpy, null);
});
test('이 지역 요약: 필지·동 단계는 중심 동, 구 단계는 서울 전체. 기준일이 지났으면 지연', async () => {
  const d = (await querySummary(db, 37.5, 127.035, 'parcel', today));
  assert.equal(d.name, '역삼동'); assert.equal(d.landPpy, 119_000_000); assert.equal(d.dealN, 68);
  assert.equal(d.rent1fPpy, null); assert.equal(d.vacancy, null); assert.equal(d.delayed, true);
  const s = (await querySummary(db, 37.5, 127.035, 'gu', today));
  assert.equal(s.name, '서울'); assert.equal(s.level, 'seoul'); assert.equal(s.delayed, false);
});
test('상세: 요약 값, 실거래(해제 포함), 추정가, 비교 거래, 임대 자료 없음', async () => {
  const x = (await queryDetail(db, 1, { today }));
  assert.equal(x.jibunAddr, '서울특별시 강남구 역삼동 836-37');
  assert.equal(x.lastDeal.amount, 9_900_000_000);
  assert.equal(x.deals.length, 3); assert.equal(x.deals[0].cancelled, true);
  assert.equal(x.estimate.value, 10_500_000_000);
  assert.equal(x.rent.state, 'none'); assert.equal(x.rent.monthlyIncome, null);
  assert.deepEqual(x.comps.map((c) => c.id), [5, 2, 4]);   // 가까운 순 3건. 실거래 없는 건물(7, 8)은 비교 거래에 안 나온다
  assert.ok(x.comps[0].distanceM > 50 && x.comps[0].distanceM < 200);
  assert.equal(x.info.farLimit, 250); assert.equal(x.info.bcrLimit, 50);
  assert.deepEqual(x.tenants, []);
  assert.equal((await queryDetail(db, 999)), null);
  assert.equal((await queryDetail(db, 4, { today })).estimate, null);  // 대장 기준 건물: 건물 정보는 있고 가격(최근 실거래, 추정가)은 없다
  const nd = (await queryDetail(db, 7, { today }));
  assert.equal(nd.lastDeal, null); assert.equal(nd.estimate, null); assert.deepEqual(nd.deals, []);
  assert.equal(nd.info.floorsUp, 5); assert.ok(nd.comps.length > 0);
});
test('건물 검색', async () => {
  assert.deepEqual((await searchBuildings(db, '818')).map((s) => s.buildingId), [2]);
  assert.deepEqual((await searchBuildings(db, '에이빌딩')).map((s) => s.buildingId), [1]);
  assert.deepEqual((await searchBuildings(db, '8')), []);
});
test('임대료 알려주기: 층과 월세는 필수, 숫자가 아니거나 0 이하면 받지 않는다', async () => {
  assert.deepEqual(validateRentReport({ floor: '1', rent: 750, deposit: 2 }), { ok: true, value: { band: '1', deposit: 200_000_000, rent: 7_500_000, fee: null, contractYm: null } });
  assert.deepEqual(validateRentReport({ rent: 750 }), { ok: false, field: 'floor' });
  assert.deepEqual(validateRentReport({ floor: '1' }), { ok: false, field: 'rent' });
  assert.deepEqual(validateRentReport({ floor: '1', rent: 0 }), { ok: false, field: 'rent' });
  assert.deepEqual(validateRentReport({ floor: '1', rent: '750' }), { ok: false, field: 'rent' });
  assert.deepEqual(validateRentReport({ floor: '1', rent: 750, fee: -1 }), { ok: false, field: 'fee' });
  assert.equal(validateRentReport({ floor: '3+', rent: 300, contractYm: '25년 3월' }).value.contractYm, '2025-03');
  assert.deepEqual(validateRentReport({ floor: '1', rent: 300, contractYm: '25년 13월' }), { ok: false, field: 'contractYm' });
});
test('제보는 검수 대기로 저장된다', async () => {
  const v = validateRentReport({ floor: '1', rent: 750 });
  const id = (await insertRentReport(userDb, 1, v.value, 'device-0001', today));
  assert.equal(userDb.prepare('SELECT status FROM rent_report WHERE id=?').get(id).status, 'pending');
});
test('조사 요청: 같은 기기에서 같은 동은 하루 한 번만 센다', async () => {
  assert.deepEqual((await requestSurvey(userDb, '1168010100', 'device-0001', today)), { counted: true, total: 1 });
  assert.deepEqual((await requestSurvey(userDb, '1168010100', 'device-0001', today)), { counted: false, total: 1 });
  assert.deepEqual((await requestSurvey(userDb, '1168010100', 'device-0002', today)), { counted: true, total: 2 });
  assert.deepEqual((await requestSurvey(userDb, '1168010100', 'device-0001', new Date(2026, 11, 5))), { counted: true, total: 3 });
  assert.equal((await surveyRequestCount(userDb, '1168010600')), 0);
});
test('연속 요청 제한: 같은 기기 분당 5회', async () => {
  _resetRateLimit();
  const t = 1_000_000;
  for (let i = 0; i < 5; i++) assert.equal(rateLimited('dev-aaaaaaa', t + i), false);
  assert.equal(rateLimited('dev-aaaaaaa', t + 10), true);
  assert.equal(rateLimited('dev-bbbbbbb', t + 10), false);
  assert.equal(rateLimited('dev-aaaaaaa', t + 61_000), false);
  assert.equal(cleanDeviceId('ab'), null);
  assert.equal(cleanDeviceId('abc-12345678'), 'abc-12345678');
});
test('지도 범위 조건은 Postgres 에서 상자 겹침으로 바뀐다 (물음표 순서 그대로)', async () => {
  const { translate } = await import('./dbx.ts');
  const { BBOX_SQL } = await import('./queries.ts');
  const out = translate(`SELECT b.id FROM building b JOIN building_rtree r ON r.id=b.id WHERE ${BBOX_SQL} AND b.id<>?`);
  assert.ok(out.includes('box(point(r.min_lng,r.min_lat),point(r.max_lng,r.max_lat)) && box(point($1,$2),point($3,$4))'), out);
  assert.ok(out.endsWith('b.id<>$5'));
});
test('핀: 확대 16 이하는 금액 핀만, 17부터 실거래 없는 건물도 작은 핀으로 내려준다 (묶음 없음)', async () => {
  const far = (await queryPins(db, GANGNAM, DEFAULT_FILTER, true, 16));
  assert.deepEqual(far.pins.map((p) => p.id).sort(), [1, 2, 3, 4, 5]);
  assert.equal(far.total, 5);
  assert.equal(far.groups, undefined);
  const near = (await queryPins(db, GANGNAM, DEFAULT_FILTER, true, 20));
  assert.equal(near.pins.length, 7); assert.equal(near.total, 7);
  assert.equal(near.pins.filter((p) => p.amount == null).length, 2);
  // 용도 필터는 작은 핀에도 똑같이 걸린다
  const kinds = new Set(near.pins.filter((p) => p.amount == null).map((p) => p.kind));
  for (const k of kinds) {
    const only = await queryPins(db, GANGNAM, { ...DEFAULT_FILTER, kinds: [k] }, true, 20);
    assert.ok(only.pins.every((p) => p.kind === k));
  }
});
test('대장 기준 건물: 층 구간 면적 합계로 임대 시세 합계를 낸다', async () => {
  db.exec("UPDATE building SET fa_b=100, fa_1=200, fa_2=200, fa_3=600 WHERE id=7");
  db.exec("CREATE TABLE IF NOT EXISTS public_rent_region(full TEXT PRIMARY KEY, region TEXT, lat REAL, lng REAL)");
  db.exec("CREATE TABLE IF NOT EXISTS public_rent(full TEXT, band TEXT, rent_ppy INTEGER, quarter TEXT)");
  db.exec("INSERT INTO public_rent_region VALUES('강남/테헤란로', '테헤란로', 37.5007, 127.0357)");
  for (const [band, v] of [['B', 30000], ['1', 100000], ['2', 60000], ['3+', 50000]]) db.prepare("INSERT INTO public_rent VALUES('강남/테헤란로', ?, ?, '2026Q2')").run(band, v);
  const d = (await queryDetail(db, 7, { today }));
  assert.equal(d.rent.state, 'public');
  // (100×3만 + 200×10만 + 200×6만 + 600×5만) ÷ 3.3058, 공실률 없음
  assert.equal(d.rent.monthlyIncome, Math.round((100 * 30000 + 200 * 100000 + 200 * 60000 + 600 * 50000) / 3.3058));
  db.exec('DROP TABLE public_rent; DROP TABLE public_rent_region; UPDATE building SET fa_b=NULL, fa_1=NULL, fa_2=NULL, fa_3=NULL WHERE id=7');
});
test('용도지역·도로 필터: 값이 아직 없어 빠진 건물 수를 같이 준다', async () => {
  const f = (patch) => Object.assign(cloneFilter(DEFAULT_FILTER), patch);
  assert.deepEqual(await queryUnknown(db, DEFAULT_FILTER), { zoning: null, road: null });
  assert.deepEqual(await queryUnknown(db, f({ zoning: ['r2'] })), { zoning: 2, road: null });   // 대장 기준 건물 7, 8
  assert.deepEqual(await queryUnknown(db, f({ road: ['main'], kinds: ['other'] })), { zoning: null, road: 1 });
});
