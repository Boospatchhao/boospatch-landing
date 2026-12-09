/* 숫자 표기 (기획서 3-6) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageYears, distText, inputNumber, mdText, monthly, parseNumber, pct, ppy, pyText, range, rentPpy, won, ymPin, ymText, yearMonthText } from './format.ts';

test('대지 평당가: 1억 이상은 억 소수 2자리, 미만은 만', () => {
  assert.equal(ppy(119_000_000), '1.19억');
  assert.equal(ppy(100_000_000), '1.00억');
  assert.equal(ppy(86_200_000), '8,620만');
  assert.equal(ppy(null), null);
});
test('거래금액과 범위', () => {
  assert.equal(won(19_000_000_000), '190억');
  assert.equal(won(9_900_000_000), '99억');
  assert.equal(won(4_750_000_000), '47.5억');
  assert.equal(won(920_000_000), '9.2억');
  assert.equal(won(556_000_000), '5.6억');          // 13-7: 100억 미만은 소수 1자리 (예전에는 5.56억)
  assert.equal(won(5_550_000_000), '55.5억');
  assert.equal(won(8_830_000_000), '88.3억');
  assert.equal(won(12_345_000_000), '123억');      // 100억 이상은 정수
  assert.equal(won(85_000_000), '8,500만');
  assert.equal(won(1_234_000_000_000), '1.2조');
  assert.equal(won(999_900_000_000), '9,999억');
  assert.equal(range(won(18_000_000_000), won(21_200_000_000)), '180억 ~ 212억');
  assert.equal(range(null, '1억'), null);
});
test('임대료: 평당 18만, 월 9,200만', () => {
  assert.equal(rentPpy(180_000), '18만');
  assert.equal(rentPpy(197_000), '19.7만');
  assert.equal(monthly(92_000_000), '9,200만');
  assert.equal(monthly(26_800_000), '2,680만');
  assert.equal(monthly(356_670_000), '3억 5,667만');
  assert.equal(monthly(300_000_000), '3억');
  assert.equal(monthly(99_996_000), '1억');
  assert.equal(monthly(1_250_000_000), '12억 5,000만');
  assert.equal(monthly(133_215_100_650), '1,332억 1,510만');
});
test('수익률은 소수 1자리, 음수 0 을 만들지 않는다', () => {
  assert.equal(pct(5.61), '5.6%');
  assert.equal(pct(-1.84), '-1.8%');
  assert.equal(pct(-0.01), '0.0%');
  assert.equal(pct(null), null);
});
test('면적, 날짜, 거리', () => {
  assert.equal(pyText(519.3), '157.1평');
  assert.equal(ymText(202510), '25년 10월');
  assert.equal(ymPin(202403), '24.03');
  assert.equal(mdText('2026-11-28'), '11월 28일');
  assert.equal(yearMonthText('1990-06-15'), '1990년 6월');
  assert.equal(ageYears('1990-06-15', new Date(2026, 11, 4)), 36);
  assert.equal(ageYears('1990-12-15', new Date(2026, 11, 4)), 35);
  assert.equal(distText(123), '120m');
  assert.equal(distText(1240), '1.2km');
});
test('입력칸 숫자 왕복', () => {
  assert.equal(inputNumber(9200), '9,200');
  assert.equal(inputNumber(2.68, 2), '2.68');
  assert.equal(inputNumber(196, 2), '196');
  assert.equal(parseNumber('9,200'), 9200);
  assert.equal(parseNumber('4.5'), 4.5);
  assert.equal(parseNumber('abc'), null);
  assert.equal(parseNumber(''), null);
});
