/* 임대료 제보 검수 + 현장조사 입력 (다음 작업 [5]) — 임시 DB 로 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  RENT_SURVEY_DDL, addSurvey, applyReport, deleteSurvey, listReports, listSurveys, rejectReport, rentPpy, reportCounts,
  userSurveySource, validateSurvey,
} from './rentAdmin.ts';
import { wrapSqlite } from './dbx.ts';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const TODAY = new Date('2026-12-07T09:00:00+09:00');

function db() {
  const d = new Database(':memory:');
  d.exec(`CREATE TABLE rent_report (id INTEGER PRIMARY KEY AUTOINCREMENT, building_id INTEGER NOT NULL, floor_band TEXT NOT NULL,
    deposit INTEGER, rent INTEGER NOT NULL, fee INTEGER, contract_ym TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, device_id TEXT NOT NULL);`);
  d.exec(RENT_SURVEY_DDL);
  return d;
}
const base = { buildingId: 7, band: '1', area: '66.1', deposit: '5000', rent: '300', fee: '30', basis: 'contract', surveyDate: '2026-12-01', method: '현장 방문', contractYm: '2026-11', surveyor: '하오' };
const AT = { lat: 37.5, lng: 127.03 };

test('입력 검사: 필수 칸, 단위(만 → 원), 범위, 날짜, 조사 방식', async () => {
  const v = validateSurvey(base, { today: TODAY });
  assert.ok(v.ok);
  assert.equal(v.value.rent, 3_000_000);
  assert.equal(v.value.deposit, 50_000_000);
  assert.equal(v.value.fee, 300_000);
  assert.equal(v.value.area, 66.1);
  for (const [k, bad] of [['band', '4'], ['area', ''], ['area', '1'], ['rent', '0'], ['rent', 'abc'], ['basis', 'x'], ['surveyDate', '12월 1일'],
    ['surveyDate', '2027-01-30'], ['method', '전화'], ['method', '사용자 제보'], ['contractYm', '26.11'], ['surveyor', ' '], ['buildingId', 0]]) {
    const r = validateSurvey({ ...base, [k]: bad }, { today: TODAY });
    assert.equal(r.ok, false, `${k}=${bad}`);
    assert.equal(r.field, k);
  }
  assert.ok(validateSurvey({ ...base, deposit: '', fee: '', contractYm: '' }, { today: TODAY }).ok, '보증금·관리비·계약 시기는 비워도 된다');
});

test('평당 월세 = 월세 ÷ (전용 ㎡ ÷ 3.3058), 관리비는 넣지 않는다', async () => {
  assert.equal(rentPpy(3_000_000, 66.116), 150_000);
  const d = db();
  const v = validateSurvey(base, { today: TODAY });
  const id = (await addSurvey(d, v.value, AT, null, TODAY));
  const row = d.prepare('SELECT * FROM rent_survey WHERE id=?').get(id);
  assert.equal(row.rent_ppy, rentPpy(3_000_000, 66.1));
  assert.equal(row.lat, 37.5);
  assert.equal((await listSurveys(d, { buildingId: 7 })).length, 1);
  assert.ok((await deleteSurvey(d, id)));
  assert.equal((await listSurveys(d)).length, 0);
});

test('제보 반영: 전용면적을 넣어야 하고, 반영하면 조사 한 행 + 상태 applied, 다시 반영할 수 없다', async () => {
  const d = db();
  d.prepare("INSERT INTO rent_report(building_id,floor_band,deposit,rent,fee,contract_ym,created_at,device_id) VALUES(7,'2',100000000,2500000,NULL,'2026-10','2026-12-05T00:00:00Z','dev12345')").run();
  const extra = { area: '82.6', basis: 'contract', surveyDate: '2026-12-07', surveyor: '하오' };
  assert.deepEqual((await applyReport(wrapSqlite(d), 1, { ...extra, area: '' }, AT, TODAY)), { ok: false, field: 'area' });
  assert.equal((await reportCounts(d)).pending, 1, '실패하면 대기 그대로');
  const r = (await applyReport(wrapSqlite(d), 1, extra, AT, TODAY));
  assert.ok(r.ok);
  const s = d.prepare('SELECT * FROM rent_survey WHERE id=?').get(r.surveyId);
  assert.equal(s.floor_band, '2');
  assert.equal(s.deposit, 100_000_000);
  assert.equal(s.rent, 2_500_000);
  assert.equal(s.fee, null);
  assert.equal(s.method, '사용자 제보');
  assert.equal(s.report_id, 1);
  assert.equal(s.contract_ym, '2026-10');
  assert.deepEqual((await reportCounts(d)), { pending: 0, applied: 1, rejected: 0 });
  assert.equal((await applyReport(wrapSqlite(d), 1, extra, AT, TODAY)).ok, false);
  assert.equal((await rejectReport(d, 1)), false, '반영한 제보는 반려할 수 없다');
});

test('반려: 대기 중인 제보만, 조사는 만들지 않는다', async () => {
  const d = db();
  d.prepare("INSERT INTO rent_report(building_id,floor_band,rent,created_at,device_id) VALUES(9,'1',1000000,'2026-12-05T00:00:00Z','dev12345')").run();
  assert.ok((await rejectReport(d, 1)));
  assert.equal((await listReports(d, 'rejected')).length, 1);
  assert.equal((await listReports(d, 'pending')).length, 0);
  assert.equal((await listSurveys(d)).length, 0);
});

test('상세 화면용 조회: 건물 하나, 상자 안', async () => {
  const d = db();
  (await addSurvey(d, validateSurvey(base, { today: TODAY }).value, AT, null, TODAY));
  (await addSurvey(d, validateSurvey({ ...base, buildingId: 8 }, { today: TODAY }).value, { lat: 37.6, lng: 127.1 }, null, TODAY));
  const src = (await userSurveySource(d));
  assert.equal((await src.of(7)).length, 1);
  assert.equal((await src.near({ swLat: 37.49, swLng: 127.02, neLat: 37.51, neLng: 127.04 })).length, 1);
});
