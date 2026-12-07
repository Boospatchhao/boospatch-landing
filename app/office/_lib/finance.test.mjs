/* 주변 금융 지점 정리 (기획서 12-6, 13-5) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classify, distanceM, quadrantRects, roundCoord, summarizeBranches } from './finance.ts';

const DICT = JSON.parse(readFileSync(new URL('../_data/finance-dictionary.json', import.meta.url), 'utf8'));

const C = { lat: 37.5, lng: 127.036 };
const p = (id, name, cat, dLat = 0.001, extra = {}) => ({ id, place_name: name, category_name: cat, x: String(C.lng), y: String(C.lat + dLat), road_address_name: '서울 강남구 테헤란로 1', place_url: `http://place.map.kakao.com/${id}`, ...extra });
const BANK = '금융,보험 > 금융서비스 > 은행';

const SEC = '금융,보험 > 금융서비스 > 증권';
const k = (name, cat) => classify(p('x', name, cat), DICT);

test('이름 사전으로 구분 (13-5): 은행, 증권사, 저축은행, 상호금융', () => {
  assert.deepEqual(k('신한은행 역삼역금융센터', `${BANK} > 신한은행`), { kind: 'bank', brand: '신한은행', composite: false });
  assert.deepEqual(k('KB국민은행 선릉역', `${BANK} > KB국민은행`), { kind: 'bank', brand: '국민은행', composite: false });
  assert.deepEqual(k('NH농협은행 강남역금융센터', `${BANK} > NH농협은행`), { kind: 'bank', brand: '농협은행', composite: false });
  assert.deepEqual(k('서울강남농협 역삼지점', `${BANK} > 농협`), { kind: 'coop', brand: '지역농협', composite: false });
  assert.deepEqual(k('Sh수협은행 테헤란로지점', `${BANK} > 수협은행`), { kind: 'bank', brand: '수협은행', composite: false });
  assert.deepEqual(k('서울수협 강남지점', `${BANK} > 수협`), { kind: 'coop', brand: '지역수협', composite: false });
  assert.deepEqual(k('역삼새마을금고 본점', '금융,보험 > 금융서비스 > 새마을금고'), { kind: 'coop', brand: '새마을금고', composite: false });
  assert.deepEqual(k('강남신협', '금융,보험 > 금융서비스 > 신용협동조합'), { kind: 'coop', brand: '신협', composite: false });
  assert.deepEqual(k('웰컴저축은행 강남역지점', `${BANK} > 저축은행 > 웰컴저축은행`), { kind: 'savings', brand: '저축은행', composite: false });
  assert.deepEqual(k('삼성증권 삼성타운금융센터', `${SEC} > 삼성증권`), { kind: 'securities', brand: '삼성증권', composite: false });
});
test('이름이 바뀐 증권사는 옛 이름도 지금 이름으로', () => {
  assert.equal(k('신한금융투자 강남센터', SEC).brand, '신한투자증권');
  assert.equal(k('하나금융투자 테헤란로WM', SEC).brand, '하나증권');
  assert.equal(k('하이투자증권 강남지점', SEC).brand, 'iM증권');
  assert.equal(k('이베스트투자증권 본사', SEC).brand, 'LS증권');
  assert.equal(k('DB금융투자 강남센터', SEC).brand, 'DB증권');
  assert.equal(k('미래에셋대우 강남WM', SEC).brand, '미래에셋증권');
});
test('외국은행 지점도 은행 (대표 요청 2026-12-07): 사전 이름, 없으면 카카오 외국은행 분류로', () => {
  assert.deepEqual(k('미즈호은행 서울지점', `${BANK} > 외국은행`), { kind: 'bank', brand: '미즈호은행', composite: false });
  assert.deepEqual(k('HSBC 서울지점', `${BANK} > 외국은행`), { kind: 'bank', brand: 'HSBC', composite: false });
  assert.deepEqual(k('오스트레일리아커먼웰스은행 서울지점', `${BANK} > 외국은행`), { kind: 'bank', brand: '오스트레일리아커먼웰스은행', composite: false });
  assert.equal(k('미쓰비시UFJ은행 ATM', `${BANK} > 외국은행`), null);
  assert.deepEqual(k('크레디아그리콜 아시아증권 서울지점', SEC), { kind: 'securities', brand: '아시아증권', composite: false });
  assert.equal(k('크레디아그리콜 코퍼레이트 앤 인베스트먼트뱅크 서울지점', `${BANK} > 외국은행`).kind, 'bank');
});
test('사전에 없는 증권사는 이름의 …증권 낱말로, 증권사가 아닌 곳은 뺀다', () => {
  assert.deepEqual(k('나틱시스증권 서울지점', SEC), { kind: 'securities', brand: '나틱시스증권', composite: false });
  assert.equal(k('한국증권금융 본사', SEC), null);
  assert.equal(k('바른증권방송', SEC), null);
});
test('ATM, 자동화, 365, 무인, 금융이 아닌 곳은 뺀다', () => {
  assert.equal(k('신한은행 ATM 역삼역', `${BANK} > 신한은행`), null);
  assert.equal(k('NH농협은행 365코너 강남역', `${BANK} > ATM`), null);
  assert.equal(k('KB국민은행 무인점포', `${BANK} > KB국민은행`), null);
  assert.equal(k('우리은행 자동화기기', `${BANK} > 우리은행`), null);
  assert.equal(k('농협하나로마트 양재점', '가정,생활 > 슈퍼마켓'), null);
  assert.equal(k('증권맨 포차', '음식점 > 술집'), null);
  assert.equal(k('삼성선물', SEC), null);
  assert.equal(k('케이원투자자문', SEC), null);

});
test('은행·증권 복합점포는 증권사로 세고 복합 표시', () => {
  assert.deepEqual(k('신한PWM 강남센터', `${BANK} > 신한은행`), { kind: 'securities', brand: '신한투자증권', composite: true });
  assert.deepEqual(k('KB국민은행·KB증권 복합점포 강남', `${BANK} > KB국민은행`), { kind: 'securities', brand: 'KB증권', composite: true });
});
test('합치기: 장소 id 로 중복 제거, 반경 밖 제외, 가까운 순, 구분별·브랜드별 개수', () => {
  const s = summarizeBranches([
    p('b1', '신한은행 역삼역금융센터', `${BANK} > 신한은행`, 0.0013), p('b2', '신한은행 테헤란로지점', `${BANK} > 신한은행`, 0.003),
    p('b3', '국민은행 ATM', `${BANK} > KB국민은행`, 0.0005), p('b4', 'KB국민은행 선릉역', `${BANK} > KB국민은행`, 0.006),
    p('s1', '삼성증권 강남금융센터', `${SEC} > 삼성증권`, 0.001), p('s1', '삼성증권 강남금융센터', `${SEC} > 삼성증권`, 0.001),
    p('v1', 'OK저축은행 강남', '금융,보험 > 금융서비스 > 저축은행', 0.002), p('c1', '역삼새마을금고', '금융,보험 > 금융서비스 > 새마을금고', 0.0025),
    p('x', '증권가 김밥', '음식점 > 분식'),
  ], DICT, C, 500);
  assert.deepEqual(s.branches.map((b) => b.id), ['s1', 'b1', 'v1', 'c1', 'b2']);
  assert.deepEqual(s.counts, { bank: 2, securities: 1, savings: 1, coop: 1 });
  assert.equal(s.securities, 1); assert.equal(s.banks, 2);
  assert.equal(s.nearestSecuritiesM, 111); assert.equal(s.nearestBankM, 145);
  assert.deepEqual(s.brands[0], { brand: '신한은행', kind: 'bank', count: 2 });
});
test('결과가 없으면 0곳', () => {
  const s = summarizeBranches([], DICT, C, 500);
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
