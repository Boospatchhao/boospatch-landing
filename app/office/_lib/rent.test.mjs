/* 임대료 판정 (기획서 4-3) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandOf, bandsOfBuilding, buildRentBlock, isStale, quantile } from './rent.ts';

const today = new Date(2026, 11, 4);
const floors = [
  { gb: 'B', no: 1, area: 100 }, { gb: 'G', no: 1, area: 100 }, { gb: 'G', no: 2, area: 100 },
  { gb: 'G', no: 3, area: 100 }, { gb: 'G', no: 4, area: 100 },
];
const s = (buildingId, band, man, basis = 'contract', surveyDate = '2026-11-28') => ({ buildingId, band, rentPpy: man * 10000, basis, surveyDate, method: '현장 방문' });
const base = { buildingId: 1, floors, floorsUp: 4, floorsDown: 1, vacancy: null, today };

test('층 구분', () => {
  assert.equal(bandOf('B', 1), 'B');
  assert.equal(bandOf('G', 1), '1');
  assert.equal(bandOf('G', 2), '2');
  assert.equal(bandOf('G', 7), '3+');
  assert.deepEqual(bandsOfBuilding(floors, 4, 1), ['B', '1', '2', '3+']);
  assert.deepEqual(bandsOfBuilding([], 2, 0), ['1', '2']);
});
test('조사가 하나도 없으면 값을 만들지 않는다', () => {
  const r = buildRentBlock({ ...base, own: [], nearby: [] });
  assert.equal(r.state, 'none');
  assert.deepEqual(r.rows, []);
  assert.equal(r.monthlyIncome, null);
});
test('이 건물 실계약 → 호가 → 주변 평균 순서', () => {
  const r = buildRentBlock({
    ...base,
    own: [s(1, '1', 19.7), s(1, '2', 13.4, 'asking')],
    nearby: [s(2, '1', 17), s(3, '1', 23), s(2, 'B', 8), s(3, 'B', 9.5), s(4, 'B', 11), s(2, '3+', 12), s(3, '2', 10)],
  });
  assert.equal(r.state, 'own');
  const by = Object.fromEntries(r.rows.map((x) => [x.band, x]));
  assert.equal(by['1'].basis, 'contract'); assert.equal(by['1'].rentPpy, 197000); assert.equal(by['1'].own, true);
  assert.equal(by['2'].basis, 'asking'); assert.equal(by['2'].rentPpy, 134000);
  assert.equal(by['B'].basis, 'nearby'); assert.equal(by['B'].rentPpy, 95000);
  assert.equal(by['3+'].basis, 'nearby');
  assert.equal(r.ownContractBands, 1);
  assert.equal(r.nearbyContractN, 3);
  assert.deepEqual(r.bases, ['contract', 'asking', 'nearby']);
});
test('범위는 같은 층 실계약 표본의 하위 25% ~ 상위 25%, 표본 3건 미만이면 없음', () => {
  const r = buildRentBlock({ ...base, own: [], nearby: [s(2, 'B', 8), s(3, 'B', 9), s(4, 'B', 10), s(5, 'B', 11), s(6, 'B', 12), s(2, '1', 20)] });
  const b = r.rows.find((x) => x.band === 'B');
  assert.equal(b.rentPpy, 100000); assert.equal(b.lo, 90000); assert.equal(b.hi, 110000);
  const f1 = r.rows.find((x) => x.band === '1');
  assert.equal(f1.lo, null); assert.equal(f1.hi, null);
  assert.equal(r.state, 'nearby');
});
test('조사일이 6개월을 넘으면 6개월 지남', () => {
  assert.equal(isStale('2026-06-03', today), true);
  assert.equal(isStale('2026-06-04', today), false);
  const r = buildRentBlock({ ...base, own: [s(1, '1', 20, 'contract', '2026-01-10')], nearby: [] });
  assert.equal(r.rows[0].stale, true);
});
test('건물 전체 임대 수입 = 층별 (평당 월세 × 층 면적) 합 × (1 − 공실률)', () => {
  const own = [s(1, 'B', 10), s(1, '1', 20), s(1, '2', 15), s(1, '3+', 12)];
  const gross = (100 / 3.3058) * (100000 + 200000 + 150000 + 120000 * 2);
  assert.equal(buildRentBlock({ ...base, own, nearby: [] }).monthlyIncome, Math.round(gross));
  const v = buildRentBlock({ ...base, own, nearby: [], vacancy: 0.112 });
  assert.equal(v.monthlyIncome, Math.round(gross * (1 - 0.112)));
  assert.equal(v.vacancyApplied, true);
});
test('값이 없는 층이 있으면 건물 전체 수입을 내지 않는다', () => {
  const r = buildRentBlock({ ...base, own: [s(1, '1', 20)], nearby: [] });
  assert.equal(r.monthlyIncome, null);
});
test('분위수', () => {
  assert.equal(quantile([1, 2, 3, 4, 5], 0.5), 3);
  assert.equal(quantile([1, 2, 3, 4], 0.25), 1.75);
});

test('공공 통계 (기획서 13-6): 현장조사가 없는 층만 채우고, 우선순위는 실계약 → 호가 → 주변 평균 → 공공 통계', () => {
  const pub = [['B', 60000], ['1', 180000], ['2', 110000], ['3+', 90000]].map(([band, rentPpy]) => ({ band, rentPpy, region: '강남대로', quarter: '202503' }));
  const only = buildRentBlock({ ...base, own: [], nearby: [], publicRent: pub });
  assert.equal(only.state, 'public');
  assert.deepEqual(only.rows.map((x) => x.basis), ['public', 'public', 'public', 'public']);
  assert.equal(only.rows.find((x) => x.band === '1').rentPpy, 180000);
  assert.ok(only.monthlyIncome > 0);                       // 공공 통계로도 임대 수입과 수익률을 낸다
  assert.deepEqual(only.publicSource, { region: '강남대로', quarter: '202503' });
  assert.deepEqual(only.bases, ['public']);
  const mixed = buildRentBlock({ ...base, own: [s(1, '1', 19.7)], nearby: [], publicRent: pub });
  assert.equal(mixed.state, 'own');
  assert.equal(mixed.rows.find((x) => x.band === '1').basis, 'contract');
  assert.equal(mixed.rows.find((x) => x.band === '2').basis, 'public');
  assert.equal(mixed.rows.every((x) => !x.stale), true);
});
