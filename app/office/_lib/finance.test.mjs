/* 주변 금융 지점 정리 (기획서 12-6) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brandOf, distanceM, isBankBranch, isSecuritiesBranch, quadrantRects, roundCoord, summarizeBranches } from './finance.ts';

const C = { lat: 37.5, lng: 127.036 };
const p = (id, name, cat, dLat = 0.001, extra = {}) => ({ id, place_name: name, category_name: cat, x: String(C.lng), y: String(C.lat + dLat), road_address_name: '서울 강남구 테헤란로 1', place_url: `http://place.map.kakao.com/${id}`, ...extra });
const BANK = '금융,보험 > 금융서비스 > 은행';

test('은행: ATM, 365코너는 지점이 아니다', () => {
  assert.equal(isBankBranch(p('1', '신한은행 역삼역금융센터', `${BANK} > 신한은행`)), true);
  assert.equal(isBankBranch(p('2', '신한은행 ATM 역삼역', `${BANK} > 신한은행`)), false);
  assert.equal(isBankBranch(p('3', '우리은행 365코너', `${BANK} > 우리은행`)), false);
  assert.equal(isBankBranch(p('4', '하나은행 역삼점', '금융,보험 > 금융서비스 > 은행 > ATM')), false);
  assert.equal(isBankBranch(p('5', '역삼새마을금고', '금융,보험 > 금융서비스 > 새마을금고')), false);
});
test('증권사: 카테고리 이름에 증권이 없는 결과는 버린다', () => {
  assert.equal(isSecuritiesBranch(p('1', '삼성증권 강남금융센터', '금융,보험 > 금융서비스 > 증권사 > 삼성증권')), true);
  assert.equal(isSecuritiesBranch(p('2', '증권맨 포차', '음식점 > 술집')), false);
});
test('브랜드: 카테고리 마지막 마디, 없으면 장소 이름에서', () => {
  assert.equal(brandOf('삼성증권 강남금융센터', '금융,보험 > 금융서비스 > 증권사 > 삼성증권'), '삼성증권');
  assert.equal(brandOf('KB국민은행 역삼역지점', `${BANK} > KB국민은행`), '국민은행');
  assert.equal(brandOf('미래에셋증권 테헤란밸리WM', '금융,보험 > 금융서비스 > 증권사'), '미래에셋증권');
  assert.equal(brandOf('NH투자증권 강남센터', ''), 'NH투자증권');
  assert.equal(brandOf('우리은행 역삼역지점', BANK), '우리은행');
});
test('합치기: 장소 id 로 중복 제거, 반경 밖 제외, 가까운 순, 구분별·브랜드별 개수', () => {
  const s = summarizeBranches({
    banks: [p('b1', '신한은행 역삼역금융센터', `${BANK} > 신한은행`, 0.0013), p('b2', '신한은행 테헤란로지점', `${BANK} > 신한은행`, 0.003),
      p('b3', '국민은행 ATM', `${BANK} > KB국민은행`, 0.0005), p('b4', 'KB국민은행 선릉역', `${BANK} > KB국민은행`, 0.006)],
    securities: [p('s1', '삼성증권 강남금융센터', '금융,보험 > 금융서비스 > 증권사 > 삼성증권', 0.001), p('x', '증권가 김밥', '음식점 > 분식')],
    wealth: [p('s1', '삼성증권 강남금융센터', '금융,보험 > 금융서비스 > 증권사 > 삼성증권', 0.001), p('w1', '신한PWM 강남센터', `${BANK} > 신한은행`, 0.002),
      p('w2', 'WM센터 카페', '음식점 > 카페', 0.001)],
  }, C, 500);
  assert.deepEqual(s.branches.map((b) => b.id), ['s1', 'b1', 'w1', 'b2']);
  assert.equal(s.securities, 1); assert.equal(s.banks, 3);
  assert.equal(s.nearestSecuritiesM, 111); assert.equal(s.nearestBankM, 145);
  assert.deepEqual(s.brands, [{ brand: '삼성증권', kind: 'securities', count: 1 }, { brand: '신한은행', kind: 'bank', count: 3 }]);
  assert.equal(s.branches[0].url, 'http://place.map.kakao.com/s1');
});
test('결과가 없으면 0곳', () => {
  const s = summarizeBranches({ banks: [], securities: [], wealth: [] }, C, 500);
  assert.equal(s.securities, 0); assert.equal(s.banks, 0); assert.equal(s.nearestBankM, null); assert.deepEqual(s.branches, []);
});
test('좌표 반올림(캐시 키)과 네 구역', () => {
  const a = roundCoord(37.50001, 127.03601, 50), b = roundCoord(37.50003, 127.03603, 50);
  assert.deepEqual(a, b);
  assert.ok(distanceM(a.lat, a.lng, 37.50001, 127.03601) < 40);
  const rects = quadrantRects(37.5, 127.036, 500).map((r) => r.split(',').map(Number));
  assert.equal(rects.length, 4);
  const west = Math.min(...rects.map((r) => r[0])), east = Math.max(...rects.map((r) => r[2]));
  const south = Math.min(...rects.map((r) => r[1])), north = Math.max(...rects.map((r) => r[3]));
  assert.ok(Math.abs(distanceM(37.5, west, 37.5, east) - 1000) < 5);
  assert.ok(Math.abs(distanceM(south, 127.036, north, 127.036) - 1000) < 5);
});
