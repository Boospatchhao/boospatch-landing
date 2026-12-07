/* 유동인구 비교 (기획서 12-13) — 5단계, 백분위, 차이가 큰 시간대 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayNight, diffSummary, multipleOf, popLevel, timesText, topPctOf } from './population.ts';

test('배수 → 5단계: 0.5 / 1 / 2 / 4 배가 경계', () => {
  assert.deepEqual([0.2, 0.5, 0.99, 1, 1.9, 2, 3.9, 4, 12].map(popLevel), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(multipleOf(260, 100), 2.6);
  assert.equal(multipleOf(10, 0), null);
  assert.equal(timesText(2.63), '2.6');
  assert.equal(timesText(12.4), '12');
});

test('분위값 101개에서 상위 몇 %', () => {
  const q = Array.from({ length: 101 }, (_, i) => i * 10);   // 0, 10, …, 1000
  assert.equal(topPctOf(q, 910), 9);      // 하위 91% 지점 → 상위 9%
  assert.equal(topPctOf(q, 1000), 0);
  assert.equal(topPctOf(q, -5), 100);
  assert.equal(topPctOf([], 5), null);
  assert.equal(topPctOf(q, null), null);
});

test('하루 종일 많고, 차이가 가장 큰 시간대를 이어 붙인다', () => {
  const ref = Array(24).fill(100);
  const area = ref.map((v, h) => (h >= 11 && h < 15 ? 500 : h === 15 ? 300 : 150));
  assert.deepEqual(diffSummary(area, ref), { side: 'above', from: 11, to: 15 });
  const low = ref.map((v, h) => (h === 3 ? 10 : 90));
  assert.deepEqual(diffSummary(low, ref), { side: 'below', from: 3, to: 4 });
  const mixed = ref.map((v, h) => (h < 12 ? 50 : 400));
  assert.equal(diffSummary(mixed, ref).side, 'mixed');
  assert.equal(diffSummary(ref, ref), null);
});

test('낮과 밤 비율은 12-4 와 같은 시간 구분', () => {
  const h = Array.from({ length: 24 }, (_, i) => (i >= 9 && i <= 18 ? 300 : 100));
  assert.equal(dayNight(h), 3);
  assert.equal(dayNight(null), null);
});
