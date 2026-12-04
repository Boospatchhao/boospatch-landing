/* 수익률 계산식 (기획서 4-3) — 캔버스 C-5, C-6, C-8 의 숫자와 맞는지 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcYield, yieldDefaults } from './yield.ts';
import { monthly, pct, won } from './format.ts';

const EOK = 100_000_000, MAN = 10_000;

test('C-5: 매입가 105억, 월 2,680만, 대출 60%, 금리 4.5%', () => {
  const r = calcYield({ price: 105 * EOK, rent: 2680 * MAN, deposit: 2.68 * EOK, ltvPct: 60, ratePct: 4.5 });
  assert.equal(pct(r.surface), '3.1%');
  assert.equal(won(r.loan), '63억');
  assert.equal(monthly(r.monthlyInterest), '2,363만');
  assert.equal(pct(r.equity), '0.9%');
  assert.equal(r.negativeEquityYield, false);
});
test('C-6: 매입가 196억, 월 9,200만', () => {
  const r = calcYield({ price: 196 * EOK, rent: 9200 * MAN, deposit: 9.2 * EOK, ltvPct: 60, ratePct: 4.5 });
  assert.equal(pct(r.surface), '5.6%');
  assert.equal(won(r.loan), '118억');
  assert.equal(monthly(r.monthlyInterest), '4,410만');
  assert.equal(pct(r.equity), '7.3%');
});
test('C-8: 대출 80%, 금리 7.5% 면 자기자본 수익률이 마이너스', () => {
  const r = calcYield({ price: 196 * EOK, rent: 9200 * MAN, deposit: 9.2 * EOK, ltvPct: 80, ratePct: 7.5 });
  assert.equal(won(r.loan), '157억');
  assert.equal(monthly(r.monthlyInterest), '9,800만');
  assert.equal(pct(r.equity), '-1.8%');
  assert.equal(r.negativeEquityYield, true);
});
test('보증금은 자기자본에서 빼지 않는다 (11장 4번)', () => {
  const a = calcYield({ price: 100 * EOK, rent: 3000 * MAN, deposit: 0, ltvPct: 50, ratePct: 4 });
  const b = calcYield({ price: 100 * EOK, rent: 3000 * MAN, deposit: 30 * EOK, ltvPct: 50, ratePct: 4 });
  assert.equal(a.equity, b.equity);
});
test('값이 없으면 숫자를 만들지 않는다', () => {
  const r = calcYield({ price: 44 * EOK, rent: null, deposit: null, ltvPct: 60, ratePct: 4.5 });
  assert.equal(r.surface, null);
  assert.equal(r.equity, null);
  assert.equal(won(r.loan), '26.4억');
  assert.equal(monthly(r.monthlyInterest), '990만');
  assert.deepEqual(calcYield({ price: null, rent: 100, deposit: null, ltvPct: 60, ratePct: 4.5 }).surface, null);
});
test('대출 100% 면 자기자본이 0 이라 자기자본 수익률을 내지 않는다', () => {
  assert.equal(calcYield({ price: EOK, rent: MAN, deposit: null, ltvPct: 100, ratePct: 4 }).equity, null);
});
test('기본값: 매입가는 추정가, 보증금은 월세 × 10, 대출 60%, 금리 4.5%', () => {
  assert.deepEqual(yieldDefaults(196 * EOK, 9200 * MAN), { price: 196 * EOK, rent: 9200 * MAN, deposit: 920_000_000, ltvPct: 60, ratePct: 4.5 });
  assert.deepEqual(yieldDefaults(null, null), { price: null, rent: null, deposit: null, ltvPct: 60, ratePct: 4.5 });
});
