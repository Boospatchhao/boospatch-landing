/* 입지 결론 규칙 (기획서 12-7) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conclude, dayMean, dayNightRatio, financeConditions, locationType, topAgePair } from './area.ts';

const base = { dayNight: null, amAlightRatio: null, stationWithin: null, stationTopPct: null, foodRetailShare: null, workersTopPct: null, incomeTopPct: null, securities: null, banks: null };
const m = (p) => ({ ...base, ...p });
const states = (x) => Object.fromEntries(financeConditions(x).map((c) => [c.key, c.state]));

test('업무지구: 주간·야간 2.0 이상, 출근 시간 하차·승차 2.0 이상', () => {
  assert.equal(locationType(m({ dayNight: 3.2, amAlightRatio: 4.1 })), 'office');
  assert.equal(locationType(m({ dayNight: 2.0, amAlightRatio: 2.0 })), 'office');
  assert.equal(locationType(m({ dayNight: 1.99, amAlightRatio: 4.1 })), 'mixed');
});
test('역세권 상업지: 역 상위 20%, 외식·소매 60% 이상. 업무지구가 먼저다', () => {
  assert.equal(locationType(m({ dayNight: 1.4, amAlightRatio: 1.2, stationTopPct: 12, foodRetailShare: 0.66 })), 'station');
  assert.equal(locationType(m({ dayNight: 1.4, amAlightRatio: 1.2, stationTopPct: 21, foodRetailShare: 0.66 })), 'mixed');
  assert.equal(locationType(m({ dayNight: 3, amAlightRatio: 3, stationTopPct: 1, foodRetailShare: 0.9 })), 'office');
});
test('주거 배후지: 주간·야간 1.0 미만, 출근 시간 하차·승차 1.0 미만', () => {
  assert.equal(locationType(m({ dayNight: 0.8, amAlightRatio: 0.4 })), 'residential');
  assert.equal(locationType(m({ dayNight: 1.0, amAlightRatio: 0.4 })), 'mixed');
});
test('혼합: 어느 것에도 해당하지 않음. 판정할 숫자가 하나도 없으면 유형을 내지 않는다', () => {
  assert.equal(locationType(m({ dayNight: 1.3, amAlightRatio: 1.1 })), 'mixed');
  assert.equal(locationType(m({ dayNight: 0.8 })), 'mixed');
  assert.equal(locationType(base), null);
});
test('금융 지점 조건 5개', () => {
  const s = states(m({ workersTopPct: 4, dayNight: 3.2, incomeTopPct: 38, stationWithin: true, stationTopPct: 6, securities: 3, banks: 11 }));
  assert.deepEqual(s, { workers: 'met', daytime: 'met', income: 'unmet', station: 'met', cluster: 'met' });
  const c = conclude(m({ workersTopPct: 4, dayNight: 3.2, incomeTopPct: 38, stationWithin: true, stationTopPct: 6, securities: 3, banks: 11, amAlightRatio: 4.1 }));
  assert.equal(c.met, 4); assert.equal(c.total, 5); assert.equal(c.bonus, true); assert.equal(c.type, 'office');
});
test('경계값', () => {
  assert.equal(states(m({ workersTopPct: 20 })).workers, 'met');
  assert.equal(states(m({ workersTopPct: 20.1 })).workers, 'unmet');
  assert.equal(states(m({ dayNight: 1.5 })).daytime, 'met');
  assert.equal(states(m({ dayNight: 1.49 })).daytime, 'unmet');
  assert.equal(states(m({ incomeTopPct: 30 })).income, 'met');
  assert.equal(states(m({ stationWithin: true, stationTopPct: 30 })).station, 'met');
  assert.equal(states(m({ stationWithin: true, stationTopPct: 31 })).station, 'unmet');
  assert.equal(states(m({ securities: 2, banks: 0 })).cluster, 'met');
  assert.equal(states(m({ securities: 1, banks: 5 })).cluster, 'met');
  assert.equal(states(m({ securities: 1, banks: 4 })).cluster, 'unmet');
});
test('자료 없음은 분모에서 뺀다', () => {
  const c = conclude(m({ workersTopPct: 4, dayNight: 3.2, stationWithin: true, stationTopPct: 6 }));
  assert.equal(c.met, 3); assert.equal(c.total, 3); assert.equal(c.bonus, false);
  assert.deepEqual(c.conditions.filter((x) => x.state === 'na').map((x) => x.key), ['income', 'cluster']);
  assert.deepEqual(conclude(base).total, 0);
});
test('역: 500m 안에 없으면 해당 안 됨, 역은 있는데 승하차 자료가 없으면 자료 없음', () => {
  assert.equal(states(m({ stationWithin: false, stationTopPct: 1 })).station, 'unmet');
  assert.equal(states(m({ stationWithin: true })).station, 'na');
  assert.equal(states(base).station, 'na');
});
test('2개 이하여도 부정 결론을 만들지 않는다 (덧붙이는 줄이 없을 뿐)', () => {
  const c = conclude(m({ workersTopPct: 80, dayNight: 0.7, incomeTopPct: 90, stationWithin: false, securities: 0, banks: 1, amAlightRatio: 0.3 }));
  assert.equal(c.met, 0); assert.equal(c.total, 5); assert.equal(c.bonus, false); assert.equal(c.type, 'residential');
});
test('주간·야간 비율과 낮 평균', () => {
  const hours = Array.from({ length: 24 }, (_, h) => (h >= 9 && h <= 18 ? 3200 : 1000));
  assert.equal(dayNightRatio(hours), 3.2);
  assert.equal(dayMean(hours), 3200);
  assert.equal(dayNightRatio(null), null);
  assert.equal(dayNightRatio([1, 2]), null);
});
test('연령대: 이웃한 두 연령대 중 가장 큰 묶음', () => {
  assert.deepEqual(topAgePair({ u20: 5, a20: 15, a30: 30, a40: 28, a50: 12, a60: 10 }), { label: '30~40대', share: 0.58 });
  assert.equal(topAgePair({}), null);
});
