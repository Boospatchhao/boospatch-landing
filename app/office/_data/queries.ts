/* ==========================================================================
   오피스/건물 조회 쿼리 (기획서 7-2). DB 핸들을 받아서 동작한다 — 테스트는 임시 DB 를 넣는다.
   화면은 외부 공공 API 를 직접 부르지 않고 여기서 읽은 값만 받는다.
   ========================================================================== */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { BCR_LIMIT, FILTER_RANGE, KINDS, M2_PER_PY, MAP, RENT, ZONING_OPTIONS, ZOOM } from '../_lib/constants.ts';
import type { OfficeFilter } from '../_lib/filters.ts';
import { buildRentBlock, type FloorRow, type PublicRentRow, type SurveyRow } from '../_lib/rent.ts';
import type {
  AreaItem, AreaSummary, BuildingDetail, Comp, DealRow, ListResponse, ListRow, Pin, PinsResponse, SearchItem,
} from '../_lib/types.ts';

export type { Db } from './dbx';
import type { Db } from './dbx';
export interface Bounds { swLat: number; swLng: number; neLat: number; neLng: number }

const EOK = 100_000_000;
// 핀을 찍는 건물: 실거래가 있거나, 대장 기준으로 넣은 건물(reg=1, 가격 없이 핀만. 2026-12-09 대표 지시)
const PINNABLE = `b.kind IN (${KINDS.map((k) => `'${k}'`).join(',')}) AND (b.last_deal_amount IS NOT NULL OR b.reg=1)`;
/** 가격이 있는 건물만 (주변 비교 거래 등) */
const PRICED = `b.kind IN (${KINDS.map((k) => `'${k}'`).join(',')}) AND b.last_deal_amount IS NOT NULL`;

export function parseBounds(v: string | null): Bounds | null {
  if (!v) return null;
  const p = v.split(',').map(Number);
  if (p.length !== 4 || p.some((x) => !Number.isFinite(x))) return null;
  const [swLng, swLat, neLng, neLat] = p;
  if (swLat > neLat || swLng > neLng) return null;
  return { swLat, swLng, neLat, neLng };
}

function pointInRing(lng: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** 동 경계는 자주 읽고 바뀌지 않는다. DB 핸들마다 한 번만 읽는다 */
const dongCache = new WeakMap<object, { code: string; name: string; gu: string; lat: number; lng: number; ring: [number, number][] }[]>();
async function dongs(db: Db) {
  let d = dongCache.get(db);
  if (!d) {
    d = (await db.prepare("SELECT code, name, gu_code, lat, lng, polygon FROM area_stat WHERE level='dong'").all())
      .map((r: any) => ({ code: r.code, name: r.name, gu: r.gu_code, lat: r.lat, lng: r.lng, ring: r.polygon ? JSON.parse(r.polygon) : [] }));
    dongCache.set(db, d!);
  }
  return d!;
}

/** 좌표가 속한 동. 서울 밖이면 null */
export async function dongAt(db: Db, lat: number, lng: number) {
  return (await dongs(db)).find((d) => d.ring.length > 3 && pointInRing(lng, lat, d.ring)) ?? null;
}
export const inSeoul = async (db: Db, lat: number, lng: number) => (await dongAt(db, lat, lng)) != null;
const centerOf = (b: Bounds) => ({ lat: (b.swLat + b.neLat) / 2, lng: (b.swLng + b.neLng) / 2 });

/** 필터 → WHERE 절 */
export function filterWhere(f: OfficeFilter, today: Date = new Date()): { sql: string; params: any[] } {
  const w: string[] = [PINNABLE];
  const p: any[] = [];
  const inList = (col: string, xs: string[]) => { w.push(`${col} IN (${xs.map(() => '?').join(',')})`); p.push(...xs); };
  if (f.gu.length) inList('b.gu_code', f.gu);
  if (f.kinds.length) inList('b.kind', f.kinds);
  if (f.price[0] > FILTER_RANGE.price.min) { w.push('b.last_deal_amount >= ?'); p.push(f.price[0] * EOK); }
  if (f.price[1] < FILTER_RANGE.price.max) { w.push('b.last_deal_amount <= ?'); p.push(f.price[1] * EOK); }
  if (f.land[0] > FILTER_RANGE.land.min) { w.push('b.land_area >= ?'); p.push(f.land[0] * M2_PER_PY); }
  if (f.land[1] < FILTER_RANGE.land.max) { w.push('b.land_area <= ?'); p.push(f.land[1] * M2_PER_PY); }
  if (f.age != null) {
    const d = new Date(today.getFullYear() - f.age, today.getMonth(), today.getDate());
    w.push('b.approved_date >= ?');
    p.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  if (f.road.length) inList('b.road_class', f.road);
  if (f.zoning.length) inList('b.zoning', ZONING_OPTIONS.filter((z) => f.zoning.includes(z.key)).map((z) => z.match));
  if (f.trade) { w.push('b.id IN (SELECT building_id FROM building_trade WHERE code=?)'); p.push(f.trade); }   // 이 상권 건물만
  if (f.period != null) {
    const d = new Date(today.getFullYear() - f.period, today.getMonth(), today.getDate());
    w.push('b.last_deal_date >= ?');
    p.push(isoToday(d));
  }
  return { sql: w.join(' AND '), params: p };
}

const RTREE = 'JOIN building_rtree r ON r.id=b.id';
/** 지도 범위와 필지 상자가 겹치는 건물. 이 문장 그대로를 dbx.translate 가 Postgres 의 상자 겹침(&&, GiST 인덱스)으로 바꾼다 — 글자를 바꾸면 그쪽도 같이 */
export const BBOX_SQL = 'r.max_lng>=? AND r.max_lat>=? AND r.min_lng<=? AND r.min_lat<=?';
const inBounds = (b: Bounds) => ({ sql: BBOX_SQL, params: [b.swLng, b.swLat, b.neLng, b.neLat] });

/** 실거래가 없는 건물은 필지 도형을 내려주지 않는다 (한 화면에 수백 곳이라 지도가 도형으로 덮이고 느려진다). 선택하면 상세 응답의 도형을 그린다 */
/** GET /buildings/pins — 한 번에 MAP.maxPins 개까지. 넘으면 실거래가 있는 건물 먼저, 그다음 지도 중심에서 가까운 순 */
/** 실거래 없는 건물은 zoom 이 ZOOM.noDealPins 이상일 때만 내려준다 (2026-12-09 오후 대표 지시: 회색 묶음을 없애고 건물마다 작은 핀).
    작은 핀은 서로 겹치면 하나만 보이므로, 화면 약 ND_CELL px 칸마다 한 곳(번호가 가장 작은 건물)만 내려준다. 칸은 화면이 아니라 좌표에 붙어 있어 지도를 끌어도 같은 건물이 남는다.
    zoom 을 안 주면 예전처럼 전부 핀으로 내려준다 */
const ND_CELL = { w: 30, h: 18 };
export async function queryPins(db: Db, b: Bounds, f: OfficeFilter, withPolygon = true, zoom: number | null = null): Promise<PinsResponse> {
  const c = centerOf(b);
  if (!(await inSeoul(db, c.lat, c.lng))) return { outOfService: true, pins: [], truncated: false, total: 0, surveyInView: false };
  const split = zoom != null;
  const fwAll = filterWhere(f), bw = inBounds(b);
  const fw = split ? { sql: `${fwAll.sql} AND b.last_deal_amount IS NOT NULL`, params: fwAll.params } : fwAll;
  const k = Math.cos((c.lat * Math.PI) / 180) ** 2;
  const rows = (await db.prepare(
    `SELECT b.id, b.jibun, b.lat, b.lng, b.kind, b.last_deal_amount amount, b.last_deal_ppy ppy, b.last_deal_ym ym, b.has_rent,
            ${withPolygon ? 'CASE WHEN b.last_deal_amount IS NULL THEN NULL ELSE b.polygon END' : 'NULL'} polygon
       FROM building b ${RTREE} WHERE ${bw.sql} AND ${fw.sql}
      ORDER BY (CASE WHEN b.last_deal_amount IS NULL THEN 1 ELSE 0 END), (b.lat-?)*(b.lat-?) + (b.lng-?)*(b.lng-?)*? LIMIT ?`,
  ).all(...bw.params, ...fw.params, c.lat, c.lat, c.lng, c.lng, k, MAP.maxPins + 1));
  const truncated = rows.length > MAP.maxPins;
  const pins: Pin[] = rows.slice(0, MAP.maxPins).map((r: any) => ({
    id: r.id, jibun: r.jibun, lat: r.lat, lng: r.lng, kind: r.kind, amount: r.amount, ppy: r.ppy, ym: r.ym,
    hasRent: !!r.has_rent, polygon: r.polygon ? JSON.parse(r.polygon) : null,
  }));
  let total = truncated
    ? (await db.prepare(`SELECT COUNT(*) n FROM building b ${RTREE} WHERE ${bw.sql} AND ${fw.sql}`).get(...bw.params, ...fw.params)).n
    : pins.length;
  if (split && zoom! >= ZOOM.noDealPins) {
    const perPx = 360 / (256 * 2 ** zoom!);
    const gLng = ND_CELL.w * perPx, gLat = ND_CELL.h * perPx * Math.cos((c.lat * Math.PI) / 180);
    const nd = await db.prepare(
      `SELECT b.id, b.jibun, b.lat, b.lng, b.kind, t.n
         FROM (SELECT MIN(s.id) id, COUNT(*) n
                 FROM (SELECT b.id, CAST(b.lat / ? AS INTEGER) gy, CAST(b.lng / ? AS INTEGER) gx
                         FROM building b ${RTREE} WHERE ${bw.sql} AND ${fwAll.sql} AND b.last_deal_amount IS NULL) s
                GROUP BY s.gy, s.gx) t
         JOIN building b ON b.id = t.id`,
    ).all(gLat, gLng, ...bw.params, ...fwAll.params);
    for (const r of nd as any[]) {
      pins.push({ id: r.id, jibun: r.jibun, lat: r.lat, lng: r.lng, kind: r.kind, amount: null, ppy: null, ym: null, hasRent: false, polygon: null });
      total += Number(r.n);
    }
  }
  // 임대 조사 레이어 칩은 현장조사가 있는 건물이 범위에 있을 때만 보여준다 (13-6)
  const surveyInView = !!(await db.prepare(`SELECT 1 FROM building b ${RTREE} WHERE ${bw.sql} AND b.has_rent=1 LIMIT 1`).get(...bw.params));
  return { outOfService: false, pins, truncated, total, surveyInView };
}

/** GET /buildings — 지도 범위 안 건물을 최근 거래순, 20개씩 */
export async function queryList(db: Db, b: Bounds, f: OfficeFilter, cursor: string | null): Promise<ListResponse> {
  const c = centerOf(b);
  if (!(await inSeoul(db, c.lat, c.lng))) return { outOfService: true, rows: [], nextCursor: null };
  const fw = filterWhere(f), bw = inBounds(b);
  let cw = '';
  const cp: any[] = [];
  // 최근 거래순, 그 뒤에 실거래가 없는 건물(id 큰 순). 커서: '날짜_id' 또는 실거래 없는 구간의 'none_id'
  const m = cursor ? /^(\d{4}-\d{2}-\d{2}|none)_(\d+)$/.exec(cursor) : null;
  if (m && m[1] === 'none') { cw = 'AND b.last_deal_date IS NULL AND b.id < ?'; cp.push(Number(m[2])); }
  else if (m) { cw = 'AND (b.last_deal_date < ? OR (b.last_deal_date = ? AND b.id < ?) OR b.last_deal_date IS NULL)'; cp.push(m[1], m[1], Number(m[2])); }
  const rows = (await db.prepare(
    `SELECT b.id, b.jibun, b.kind, b.lat, b.lng, b.land_area, b.total_area, b.approved_date, b.last_deal_amount amount,
            b.last_deal_ym ym, b.last_deal_date d, b.photo_url
       FROM building b ${RTREE} WHERE ${bw.sql} AND ${fw.sql} ${cw}
      ORDER BY b.last_deal_date DESC, b.id DESC LIMIT ?`,   // 실거래 없는 건물(NULL)은 두 DB 모두 맨 뒤
  ).all(...bw.params, ...fw.params, ...cp, MAP.listPage + 1));
  const page = rows.slice(0, MAP.listPage);
  const last = page[page.length - 1];
  return {
    outOfService: false,
    rows: page.map((r: any): ListRow => ({
      id: r.id, jibun: r.jibun, kind: r.kind, lat: r.lat, lng: r.lng, landArea: r.land_area, totalArea: r.total_area,
      builtYear: r.approved_date ? Number(r.approved_date.slice(0, 4)) : null, amount: r.amount, ym: r.ym, photoUrl: r.photo_url,
    })),
    nextCursor: rows.length > MAP.listPage && last ? `${last.d ?? 'none'}_${last.id}` : null,
  };
}

/** GET /buildings/count — 조건에 맞는 건물 수 (필터 버튼 숫자용) */
export async function queryCount(db: Db, f: OfficeFilter): Promise<number> {
  const fw = filterWhere(f);
  return counted(db, `SELECT COUNT(*) n FROM building b WHERE ${fw.sql}`, fw.params);
}
/** 건물 수는 하루 한 번 바뀐다. 같은 조건의 답을 5분 동안 기억해, 건물 15만 곳을 매번 다시 세지 않는다 (같은 조건이 동시에 와도 한 번만 센다) */
const countMemo = new WeakMap<object, Map<string, { at: number; v: Promise<number> }>>();
function counted(db: Db, sql: string, params: any[]): Promise<number> {
  let m = countMemo.get(db);
  if (!m) { m = new Map(); countMemo.set(db, m); }
  const key = sql + '' + JSON.stringify(params), hit = m.get(key);
  if (hit && Date.now() - hit.at < 300_000) return hit.v;
  const v = Promise.resolve(db.prepare(sql).get(...params)).then((r: any) => Number(r.n));
  m.set(key, { at: Date.now(), v });
  v.catch(() => m!.delete(key));
  if (m.size > 500) m.delete(m.keys().next().value as string);
  return v;
}

/** 용도지역·도로 필터를 켰을 때, 그 값이 아직 없어서 빠진 건물 수 (다른 조건은 그대로 적용). 필터를 안 켰으면 null.
    대장 기준으로 넣은 건물은 토지특성을 채우기 전까지 용도지역·도로가 비어 있다 (2026-12-09) */
export async function queryUnknown(db: Db, f: OfficeFilter): Promise<{ zoning: number | null; road: number | null }> {
  const n = async (off: 'zoning' | 'road', col: string) => {
    if (!f[off].length) return null;
    const fw = filterWhere({ ...f, [off]: [] });
    return counted(db, `SELECT COUNT(*) n FROM building b WHERE ${fw.sql} AND b.${col} IS NULL`, fw.params);
  };
  return { zoning: await n('zoning', 'zoning'), road: await n('road', 'road_class') };
}

/** 1층 임대료: 현장조사 → 없으면 공공 통계 (기획서 13-6) */
const rent1f = (r: any) => (r.rent1f_ppy != null ? { v: r.rent1f_ppy, pub: false } : r.rent1f_public_ppy != null ? { v: r.rent1f_public_ppy, pub: true } : { v: null, pub: false });
const areaItem = (r: any): AreaItem => ({
  code: r.code, level: r.level, name: r.name, lat: r.lat, lng: r.lng,
  landPpy: r.land_ppy, dealN: r.deal_n, rent1fPpy: rent1f(r).v, surveyN: r.survey_n, rent1fPublic: rent1f(r).pub,
});

/** GET /areas — 구는 25개 전부, 동은 지도 범위 안 */
export async function queryAreas(db: Db, level: 'gu' | 'dong', b: Bounds | null): Promise<{ outOfService: boolean; areas: AreaItem[] }> {
  if (level === 'gu') {
    const rows = (await db.prepare("SELECT * FROM area_stat WHERE level='gu' AND lat IS NOT NULL ORDER BY code").all());
    return { outOfService: false, areas: rows.map(areaItem) };
  }
  if (!b) return { outOfService: false, areas: [] };
  const c = centerOf(b);
  if (!(await inSeoul(db, c.lat, c.lng))) return { outOfService: true, areas: [] };
  const rows = (await db.prepare(
    "SELECT * FROM area_stat WHERE level='dong' AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ? ORDER BY code",
  ).all(b.swLat, b.neLat, b.swLng, b.neLng));
  return { outOfService: false, areas: rows.map(areaItem) };
}

/** 공공 통계 기준 분기 (가장 최근) */
const publicQuarter = async (db: Db): Promise<string | null> => {
  const has = (await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='public_rent'").get());
  return has ? (await db.prepare('SELECT MAX(quarter) q FROM public_rent').get())?.q ?? null : null;
};

const isoToday = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** GET /areas/summary — 지도 중심이 속한 동. 구 단계에서는 서울 전체 */
export async function querySummary(db: Db, lat: number, lng: number, level: 'gu' | 'dong' | 'parcel', today: Date = new Date()): Promise<AreaSummary> {
  const none: AreaSummary = {
    outOfService: true, code: null, name: null, level: null, baseDate: null, delayed: false,
    landPpy: null, dealN: 0, rent1fPpy: null, surveyN: 0, rent1fPublic: false, vacancy: null, vacancyQuarter: null,
  };
  const dong = (await dongAt(db, lat, lng));
  if (!dong) return none;
  const row = level === 'gu'
    ? (await db.prepare("SELECT * FROM area_stat WHERE level='seoul'").get())
    : (await db.prepare('SELECT * FROM area_stat WHERE code=?').get(dong.code));
  if (!row) return { ...none, outOfService: false };
  let surveyN = row.survey_n, rent = rent1f(row).v, rentPub = rent1f(row).pub;
  if (level === 'gu') {
    const s = (await db.prepare("SELECT SUM(survey_n) n FROM area_stat WHERE level='dong'").get());
    surveyN = s?.n ?? 0;
    rent = row.rent1f_ppy; rentPub = false;
  }
  // 서울 전체에 현장조사 값이 없으면 동 단위 공공 통계의 평균으로 채운다 (2026-12-08 대표 지시)
  let rent1fDong: AreaSummary['rent1fDong'] = null;
  // 한국부동산원 임대동향은 행정동이 아니라 상권 단위라, 서울 상권 전체(1층)의 평균을 쓰고 몇 곳인지 적는다
  if (level === 'gu' && rent == null && (await publicQuarter(db))) {
    const a = (await db.prepare("SELECT AVG(rent_ppy) v, COUNT(*) n FROM public_rent WHERE band='1'").get());
    if (a?.n) rent1fDong = { ppy: Math.round(a.v), quarter: (await publicQuarter(db)), scope: 'seoul', n: a.n };
  }
  return {
    rent1fDong,
    outOfService: false, code: row.code, name: row.name, level: level === 'gu' ? 'seoul' : 'dong',
    baseDate: row.base_date, delayed: row.base_date < isoToday(today),
    landPpy: row.land_ppy, dealN: row.deal_n, rent1fPpy: rent, surveyN, rent1fPublic: rentPub && rent != null,
    vacancy: row.vacancy, vacancyQuarter: row.vacancy_quarter,
  };
}

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
const boxAround = (lat: number, lng: number, meters: number): Bounds => {
  const dLat = meters / 111_000, dLng = meters / (111_000 * Math.cos((lat * Math.PI) / 180));
  return { swLat: lat - dLat, neLat: lat + dLat, swLng: lng - dLng, neLng: lng + dLng };
};

/** 건물에서 1km 안 가장 가까운 상권의 공공 통계 층별 임대료 (기획서 13-6). 표가 없거나 상권이 멀면 빈 목록 */
const PUBLIC_RENT_RADIUS_M = 1000;
async function publicRentNear(db: Db, lat: number, lng: number): Promise<PublicRentRow[]> {
  const has = (await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='public_rent_region'").get());
  if (!has) return [];
  const near = (await nearestPublicRegion(db, lat, lng));
  if (!near || near.d > PUBLIC_RENT_RADIUS_M) return [];
  return (await db.prepare('SELECT band, rent_ppy, quarter FROM public_rent WHERE full=?').all(near.full))
    .map((r: any) => ({ band: r.band, rentPpy: r.rent_ppy, region: near.region, quarter: r.quarter, distM: Math.round(near.d) }));
}
/** 좌표에서 가장 가까운 공공 통계 상권 (거리 제한 없음). d 는 상권 중심까지 미터 */
async function nearestPublicRegion(db: Db, lat: number, lng: number): Promise<{ full: string; region: string; d: number } | null> {
  const has = (await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='public_rent_region'").get());
  if (!has) return null;
  const regions: any[] = (await db.prepare('SELECT full, region, lat, lng FROM public_rent_region WHERE lat IS NOT NULL').all());
  return regions.map((r) => ({ full: r.full, region: r.region, d: haversineM(lat, lng, r.lat, r.lng) })).sort((a, b) => a.d - b.d)[0] ?? null;
}

const dealRow = (d: any, landArea: number | null): DealRow => ({
  ym: d.deal_ym, date: d.deal_date, amount: d.amount,
  landPpy: landArea ? Math.round(d.amount / (landArea / M2_PER_PY)) : d.land_ppy,
  kind: d.deal_kind, cancelled: !!d.cancelled, share: !!d.is_share,
});

/** GET /buildings/{id} */
export async function queryDetail(
  db: Db, id: number,
  opts: { today?: Date; surveyRequested?: number; userSurveys?: { of: (id: number) => Promise<any[]>; near: (box: Bounds) => Promise<any[]> } } = {},
): Promise<BuildingDetail | null> {
  const today = opts.today ?? new Date();
  const b = (await db.prepare('SELECT * FROM building WHERE id=?').get(id));
  if (!b) return null;
  const deals: DealRow[] = (await db.prepare('SELECT * FROM deal WHERE building_id=? ORDER BY deal_date DESC, id DESC').all(id))
    .map((d: any) => dealRow(d, b.land_area));
  const est = (await db.prepare('SELECT * FROM building_estimate WHERE building_id=?').get(id));
  let floors: FloorRow[] = (await db.prepare('SELECT floor_gb gb, floor_no no, area FROM building_floor WHERE building_id=?').all(id));
  // 대장 기준으로 넣은 건물은 층 표 대신 층 구간 면적 합계 4개만 있다 (지하 / 1층 / 2층 / 3층 이상). 같은 계산에 넣는다
  if (!floors.length) {
    floors = ([['B', 1, b.fa_b], ['G', 1, b.fa_1], ['G', 2, b.fa_2], ['G', 3, b.fa_3]] as ['B' | 'G', number, number | null][])
      .filter(([, , area]) => area != null && area > 0).map(([gb, no, area]) => ({ gb, no, area }));
  }

  const survey = (r: any): SurveyRow => ({
    buildingId: r.building_id, band: r.floor_band, rentPpy: r.rent_ppy, basis: r.basis, surveyDate: r.survey_date, method: r.method,
  });
  // 현장조사: 관리자 화면에서 넣은 조사(office_user.db, opts.userSurveys)가 원본이에요.
  // office.db 의 rent_survey 는 매일 수집(build_stats)이 통계용으로 복사해 둔 것이라, 원본을 받으면 그쪽만 써요 (중복 방지)
  const box = boxAround(b.lat, b.lng, RENT.nearbyRadiusM), bw = inBounds(box);
  const us = opts.userSurveys;
  const own: SurveyRow[] = (us ? await us.of(id) : (await db.prepare('SELECT * FROM rent_survey WHERE building_id=?').all(id))).map(survey);
  const nearby: SurveyRow[] = (us ? (await us.near(box)).filter((r: any) => r.building_id !== id) : (await db.prepare(
    `SELECT s.*, b.lat, b.lng FROM rent_survey s JOIN building b ON b.id=s.building_id ${RTREE} WHERE ${bw.sql} AND s.building_id<>?`,
  ).all(...bw.params, id))).filter((r: any) => haversineM(b.lat, b.lng, r.lat, r.lng) <= RENT.nearbyRadiusM).map(survey);
  const area = (await db.prepare('SELECT vacancy, base_date FROM area_stat WHERE code=?').get(b.dong_code));
  const rent = buildRentBlock({
    buildingId: id, floors, floorsUp: b.floors_up, floorsDown: b.floors_down, own, nearby, vacancy: area?.vacancy ?? null, today,
    publicRent: (await publicRentNear(db, b.lat, b.lng)),
  });

  // 주변 비교 거래 3건: 반경 1km 안, 최근 24개월에 거래된 다른 건물을 가까운 순으로
  const since = (today.getFullYear() - 2) * 100 + (today.getMonth() + 1);
  const cb = inBounds(boxAround(b.lat, b.lng, 1000));
  const comps: Comp[] = (await db.prepare(
    `SELECT b.id, b.jibun, b.lat, b.lng, b.last_deal_ppy ppy, b.last_deal_ym ym FROM building b ${RTREE}
      WHERE ${cb.sql} AND b.id<>? AND ${PRICED} AND b.last_deal_ppy IS NOT NULL AND b.last_deal_ym>=?`,
  ).all(...cb.params, id, since))
    .map((r: any): Comp => ({ id: r.id, jibun: r.jibun, distanceM: haversineM(b.lat, b.lng, r.lat, r.lng), landPpy: r.ppy, ym: r.ym }))
    .filter((c: Comp) => c.distanceM <= 1000)
    .sort((x: Comp, y: Comp) => x.distanceM - y.distanceM)
    .slice(0, 3);

  const meta = async (k: string) => { const r = (await db.prepare('SELECT value FROM meta WHERE key=?').get(k)); return r ? JSON.parse(r.value) : null; };
  const last = deals.find((d) => !d.cancelled) ?? null;
  return {
    id: b.id, pnu: b.pnu, kind: b.kind, jibunAddr: b.jibun_addr, jibun: b.jibun, dongCode: b.dong_code, dongName: b.dong_name,
    roadAddr: b.road_addr, name: b.name, lat: b.lat, lng: b.lng, polygon: b.polygon ? JSON.parse(b.polygon) : null,
    photoUrl: b.photo_url, photoDate: b.photo_date,
    lastDeal: last,
    estimate: est && est.estimate != null ? {
      value: est.estimate, low: est.low, high: est.high, landPart: est.land_part, bldPart: est.bld_part,
      baseDate: est.base_date, errorRate: est.error_rate, sampleN: est.sample_n,
    } : null,
    rent, deals, comps,
    // 임대료 자료가 없는 건물(공공 통계 상권에서 1km 밖)은 이 동의 공공 통계 값으로 채운다 (2026-12-08 대표 지시)
    rentDong: rent.state === 'none' ? await (async () => {
      const near = (await nearestPublicRegion(db, b.lat, b.lng));
      if (!near) return null;
      const r = (await db.prepare("SELECT rent_ppy, quarter FROM public_rent WHERE full=? AND band='1'").get(near.full));
      return r ? { ppy: r.rent_ppy, quarter: r.quarter, scope: 'near' as const, region: near.region, distM: Math.round(near.d) } : null;
    })() : null,
    info: {
      landArea: b.land_area, totalArea: b.total_area, zoning: b.zoning, mainUse: b.main_use,
      floorsUp: b.floors_up, floorsDown: b.floors_down, approvedDate: b.approved_date,
      bcr: b.bcr, bcrLimit: b.zoning ? BCR_LIMIT[b.zoning] ?? null : null, far: b.far, farLimit: b.far_limit,
      parking: b.parking, elevators: b.elevators, roadClass: b.road_class, roadSide: b.road_side,
      violation: b.violation == null ? null : !!b.violation,
    },
    tenants: (await db.prepare('SELECT floor, category, name FROM building_tenant WHERE building_id=?').all(id)),
    baseDate: area?.base_date ?? (await meta('base_date')),
    registerDate: (await meta('matched_at')),
    surveyRequested: opts.surveyRequested ?? 0,
  };
}

/** 우리 DB 안의 건물 검색 (지번, 건물명, 도로명) */
export async function searchBuildings(db: Db, q: string, limit = 5): Promise<SearchItem[]> {
  const t = q.trim();
  if (t.length < 2) return [];
  const like = `%${t.replace(/[%_]/g, '')}%`;
  return (await db.prepare(
    // Supabase 에서는 이 조회가 표를 읽지 않고 인덱스(building 검색용, mirror_to_supabase EXTRA_INDEX)만 읽게 맞춰 두었다.
    // 그래서 여기서 쓰는 열을 늘리면 그 인덱스에도 넣어야 한다. 지번(jibun)은 지번 주소에 들어 있어 따로 찾지 않는다.
    // 실거래 없는 건물(날짜 NULL)은 두 DB 모두 내림차순에서 맨 뒤에 온다
    `SELECT b.id, b.jibun_addr, b.name, b.road_addr, b.lat, b.lng FROM building b
      WHERE ${PINNABLE} AND (b.jibun_addr LIKE ? OR b.name LIKE ? OR b.road_addr LIKE ?)
      ORDER BY b.last_deal_date DESC, b.id DESC LIMIT ?`,
  ).all(like, like, like, limit)).map((r: any): SearchItem => ({
    label: String(r.jibun_addr).replace(/^서울특별시\s+\S+구\s+/, ''), sub: [r.name, r.road_addr?.replace(/^서울특별시\s*/, '')].filter(Boolean).join(' · ') || null,
    lat: r.lat, lng: r.lng, buildingId: r.id, type: 'building',
  }));
}
