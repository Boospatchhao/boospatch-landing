/* ==========================================================================
   필터와 지도 상태 ↔ URL 쿼리 (기획서 3-3, 8-1)
   필터 조건은 URL 이 단일 출처다. 기본값은 쿼리에 쓰지 않는다 — 초기화하면 URL 이 깨끗하다.
   ========================================================================== */
import { AGE_OPTIONS, FILTER_RANGE, KINDS, PERIOD_OPTIONS, SEOUL_GU, ZONING_OPTIONS, type Kind } from './constants.ts';

export type RoadClass = 'main' | 'back';
export interface OfficeFilter {
  gu: string[];                 // 구 코드
  kinds: Kind[];
  price: [number, number];      // 억
  land: [number, number];       // 평
  age: number | null;           // 10 | 20 | 30 년 이내, null = 상관없음
  road: RoadClass[];
  zoning: string[];             // ZONING_OPTIONS.key
  period: number | null;        // 거래 시기 1 | 3 | 5 년 이내, null = 전체
  trade?: string | null;        // 이 상권 건물만 (유동인구 상권 카드, URL ta)
}

export const DEFAULT_FILTER: OfficeFilter = {
  gu: [], kinds: [],
  price: [FILTER_RANGE.price.min, FILTER_RANGE.price.max],
  land: [FILTER_RANGE.land.min, FILTER_RANGE.land.max],
  age: null, road: [], zoning: [], period: null,
};

export const cloneFilter = (f: OfficeFilter): OfficeFilter => ({
  gu: [...f.gu], kinds: [...f.kinds], price: [...f.price], land: [...f.land], age: f.age, road: [...f.road], zoning: [...f.zoning], period: f.period, ...(f.trade ? { trade: f.trade } : {}),
});

const list = (v: string | null) => (v ? v.split(',').filter(Boolean) : []);
const inSet = <T extends string>(xs: string[], allowed: readonly T[]) => xs.filter((x): x is T => (allowed as readonly string[]).includes(x));

function parseRange(v: string | null, def: { min: number; max: number }): [number, number] {
  if (!v) return [def.min, def.max];
  const [a, b] = v.split('-').map(Number);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return [def.min, def.max];
  const lo = Math.min(Math.max(def.min, a), def.max);
  const hi = Math.min(Math.max(def.min, b), def.max);
  return lo <= hi ? [lo, hi] : [hi, lo];
}

export function parseFilter(sp: URLSearchParams): OfficeFilter {
  const age = Number(sp.get('age'));
  const yr = Number(sp.get('yr'));
  return {
    gu: inSet(list(sp.get('gu')), SEOUL_GU.map((g) => g.code)),
    kinds: inSet(list(sp.get('kind')), KINDS),
    price: parseRange(sp.get('price'), FILTER_RANGE.price),
    land: parseRange(sp.get('land'), FILTER_RANGE.land),
    age: (AGE_OPTIONS as readonly number[]).includes(age) ? age : null,
    road: inSet(list(sp.get('road')), ['main', 'back'] as const),
    zoning: inSet(list(sp.get('zone')), ZONING_OPTIONS.map((z) => z.key)),
    period: (PERIOD_OPTIONS as readonly number[]).includes(yr) ? yr : null,
    ...(/^\d{5,10}$/.test(sp.get('ta') ?? '') ? { trade: sp.get('ta') } : {}),
  };
}

const isFullRange = (r: [number, number], def: { min: number; max: number }) => r[0] <= def.min && r[1] >= def.max;

/** 필터만 쿼리로. 기본값은 쓰지 않는다 */
export function serializeFilter(f: OfficeFilter, into: URLSearchParams = new URLSearchParams()): URLSearchParams {
  for (const k of ['gu', 'kind', 'price', 'land', 'age', 'road', 'zone', 'yr', 'ta']) into.delete(k);
  if (f.gu.length) into.set('gu', f.gu.join(','));
  if (f.kinds.length) into.set('kind', f.kinds.join(','));
  if (!isFullRange(f.price, FILTER_RANGE.price)) into.set('price', `${f.price[0]}-${f.price[1]}`);
  if (!isFullRange(f.land, FILTER_RANGE.land)) into.set('land', `${f.land[0]}-${f.land[1]}`);
  if (f.age != null) into.set('age', String(f.age));
  if (f.road.length) into.set('road', f.road.join(','));
  if (f.zoning.length) into.set('zone', f.zoning.join(','));
  if (f.period != null) into.set('yr', String(f.period));
  if (f.trade) into.set('ta', f.trade);
  return into;
}

/** 적용된 조건 수 (필터 버튼 배지) */
export function filterCount(f: OfficeFilter): number {
  return (f.gu.length ? 1 : 0) + (f.kinds.length ? 1 : 0) + (isFullRange(f.price, FILTER_RANGE.price) ? 0 : 1)
    + (isFullRange(f.land, FILTER_RANGE.land) ? 0 : 1) + (f.age != null ? 1 : 0) + (f.road.length ? 1 : 0) + (f.zoning.length ? 1 : 0) + (f.period != null ? 1 : 0) + (f.trade ? 1 : 0);
}

/** '30억 ~ 100억', 최댓값이면 '30억 이상', 전체면 '전체' */
export function rangeLabel(r: [number, number], def: { min: number; max: number }, unit: string): string {
  if (isFullRange(r, def)) return '전체';
  if (r[1] >= def.max) return `${r[0]}${unit} 이상`;
  if (r[0] <= def.min) return `${r[1]}${unit} 이하`;
  return `${r[0]}${unit} ~ ${r[1]}${unit}`;
}

/** 지도 상태 */
export interface MapView { lat: number; lng: number; zoom: number }
export function parseView(sp: URLSearchParams): MapView | null {
  const lat = Number(sp.get('lat')), lng = Number(sp.get('lng')), zoom = Number(sp.get('z'));
  if (!sp.get('lat') || !sp.get('lng') || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < 30 || lat > 45 || lng < 120 || lng > 135) return null;
  return { lat, lng, zoom: Number.isFinite(zoom) && zoom >= 6 && zoom <= 21 ? Math.round(zoom) : 17 };
}
export function serializeView(v: MapView, into: URLSearchParams): URLSearchParams {
  into.set('lat', v.lat.toFixed(5));
  into.set('lng', v.lng.toFixed(5));
  into.set('z', String(v.zoom));
  return into;
}

/** 표시 옵션: 총액/단가, 레이어 칩 (기본 둘 다 켜짐) */
/** fin: 금융 지점 레이어 (기본 꺼짐, 기획서 12-2). pop: 유동인구 레이어 (기본 꺼짐, 12-13) */
/** finOff: 금융 지점 레이어에서 끈 종류 (기본 모두 켜짐, 13-5) */
export interface DisplayOpts { unit: 'total' | 'ppy'; deals: boolean; rent: boolean; fin: boolean; pop: boolean; finOff?: string[] }
const FIN_KINDS = ['bank', 'securities', 'savings', 'coop'];
export function parseDisplay(sp: URLSearchParams): DisplayOpts {
  const pop = sp.get('pop') === '1';
  return {
    unit: sp.get('unit') === 'ppy' ? 'ppy' : 'total', deals: sp.get('tx') !== '0',
    rent: !pop && sp.get('rent') !== '0',   // 유동인구를 켜면 임대 조사는 꺼진다
    fin: sp.get('fin') === '1', pop,
    ...(sp.get('fx') ? { finOff: list(sp.get('fx')).filter((k) => FIN_KINDS.includes(k)) } : {}),
  };
}
export function serializeDisplay(d: DisplayOpts, into: URLSearchParams): URLSearchParams {
  for (const k of ['unit', 'tx', 'rent', 'fin', 'pop', 'fx']) into.delete(k);
  if (d.unit === 'ppy') into.set('unit', 'ppy');
  if (!d.deals) into.set('tx', '0');
  if (!d.rent && !d.pop) into.set('rent', '0');
  if (d.fin) into.set('fin', '1');
  if (d.pop) into.set('pop', '1');
  if (d.finOff?.length) into.set('fx', d.finOff.join(','));
  return into;
}

/** 건물 고유 주소 */
export const buildingPath = (id: number | null) => (id == null ? '/office' : `/office/b/${id}`);
export function buildingIdOf(pathname: string): number | null {
  const m = /^\/office\/b\/(\d+)\/?$/.exec(pathname);
  return m ? Number(m[1]) : null;
}
