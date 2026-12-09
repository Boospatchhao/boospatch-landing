/* 필터와 지도 상태의 URL 왕복 (기획서 3-3, 8-1) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FILTER, buildingIdOf, buildingPath, cloneFilter, filterCount, parseDisplay, parseFilter, parseView, rangeLabel,
  serializeDisplay, serializeFilter, serializeView,
} from './filters.ts';
import { FILTER_RANGE, ZOOM, levelOf } from './constants.ts';

test('기본 필터는 쿼리가 비어 있다', () => {
  assert.equal(serializeFilter(DEFAULT_FILTER).toString(), '');
  assert.equal(filterCount(DEFAULT_FILTER), 0);
});
test('URL 왕복', () => {
  const f = cloneFilter(DEFAULT_FILTER);
  f.gu = ['11680', '11650']; f.kinds = ['nls', 'office']; f.price = [30, 100]; f.land = [50, 150];
  f.age = 20; f.road = ['main']; f.zoning = ['gc', 'r3']; f.period = 3;
  const back = parseFilter(new URLSearchParams(serializeFilter(f).toString()));
  assert.deepEqual(back, f);
  assert.equal(filterCount(f), 8);   // 빠른 필터로 바꾼 거래 시기도 배지 숫자에 들어간다
});
test('모르는 값은 버린다', () => {
  const f = parseFilter(new URLSearchParams('gu=99999,11680&kind=apt,land&age=15&road=x&zone=zz&price=abc&yr=2'));
  assert.equal(f.period, null);
  assert.deepEqual(f.gu, ['11680']);
  assert.deepEqual(f.kinds, ['land']);
  assert.equal(f.age, null);
  assert.deepEqual(f.road, []);
  assert.deepEqual(f.zoning, []);
  assert.deepEqual(f.price, [FILTER_RANGE.price.min, FILTER_RANGE.price.max]);
});
test('범위 라벨', () => {
  assert.equal(rangeLabel([30, 100], FILTER_RANGE.price, '억'), '30억 ~ 100억');
  assert.equal(rangeLabel([30, FILTER_RANGE.price.max], FILTER_RANGE.price, '억'), '30억 이상');
  assert.equal(rangeLabel([0, 100], FILTER_RANGE.price, '억'), '100억 이하');
  assert.equal(rangeLabel([0, FILTER_RANGE.price.max], FILTER_RANGE.price, '억'), '전체');
});
test('지도 위치와 표시 옵션', () => {
  const sp = serializeView({ lat: 37.49794, lng: 127.02761, zoom: 17 }, new URLSearchParams());
  assert.deepEqual(parseView(sp), { lat: 37.49794, lng: 127.02761, zoom: 17 });
  assert.equal(parseView(new URLSearchParams('lat=0&lng=0')), null);
  assert.equal(parseView(new URLSearchParams('')), null);
  assert.deepEqual(parseDisplay(new URLSearchParams('')), { unit: 'total', deals: true, rent: true, fin: false, pop: false });
  const d = serializeDisplay({ unit: 'ppy', deals: false, rent: true, fin: false, pop: false }, new URLSearchParams());
  assert.equal(d.toString(), 'unit=ppy&tx=0');
  assert.deepEqual(parseDisplay(d), { unit: 'ppy', deals: false, rent: true, fin: false, pop: false });
  assert.equal(serializeDisplay({ unit: 'total', deals: true, rent: true, fin: true, pop: false }, new URLSearchParams()).toString(), 'fin=1');
  // 유동인구를 켜면 임대 조사는 꺼진다 (기획서 12-13)
  const p = serializeDisplay({ unit: 'total', deals: true, rent: false, fin: false, pop: true }, new URLSearchParams());
  assert.equal(p.toString(), 'pop=1');
  assert.deepEqual(parseDisplay(p), { unit: 'total', deals: true, rent: false, fin: false, pop: true });
  assert.equal(parseDisplay(new URLSearchParams('pop=1&rent=1')).rent, false);
});
test('건물 고유 주소', () => {
  assert.equal(buildingPath(12), '/office/b/12');
  assert.equal(buildingPath(null), '/office');
  assert.equal(buildingIdOf('/office/b/12'), 12);
  assert.equal(buildingIdOf('/office'), null);
  assert.equal(buildingIdOf('/office/b/x'), null);
});
test('확대 단계', () => {
  assert.equal(levelOf(11), 'gu');
  assert.equal(levelOf(ZOOM.guMax), 'gu');
  assert.equal(levelOf(14), 'dong');
  assert.equal(levelOf(ZOOM.dongMax + 1), 'parcel');
});

test('종류 이름 (기획서 13-1): 약어와 풀네임은 한 곳에서 짝으로. URL 값은 그대로', async () => {
  const { KIND_NAMES } = await import('./constants.ts');
  const { KIND_LABEL, KIND_SHORT } = await import('./labels.ui.ts');
  assert.deepEqual(Object.values(KIND_LABEL), ['근린생활', '업무시설', '상가주택', '토지', '그 밖의 건물']);
  assert.deepEqual(Object.values(KIND_SHORT), ['근생', '업무', '상주', '토지', '기타']);
  for (const k of Object.keys(KIND_NAMES)) assert.equal(KIND_LABEL[k], KIND_NAMES[k].full);
  assert.deepEqual(parseFilter(new URLSearchParams('kind=nls,office')).kinds, ['nls', 'office']);
});

test('이 상권 건물만 (유동인구 상권 카드): URL ta, 필터 배지에 들어간다', () => {
  const f = parseFilter(new URLSearchParams('ta=3120191'));
  assert.equal(f.trade, '3120191');
  assert.equal(serializeFilter(f).toString(), 'ta=3120191');
  assert.equal(filterCount(f), 1);
  assert.equal(parseFilter(new URLSearchParams('ta=abc')).trade, undefined);
});
