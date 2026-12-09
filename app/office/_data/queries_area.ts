/* ==========================================================================
   주변 상권 조회 (기획서 12-9) — GET /buildings/{id}/area
   수집해 둔 공공 통계만 읽는다. 금융 지점 개수는 호출부가 넣어 준다 (카카오는 요청 때 부른다).
   숫자가 없는 지역은 지어내지 않는다. 그 영역은 null 로 내려가고 화면은 '자료 없음'을 보여준다.
   ========================================================================== */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { conclude, dayMean, dayNightRatio, topAgePair, type AreaMetrics } from '../_lib/area.ts';
import { AREA_RULES, SEOUL_GU } from '../_lib/constants.ts';
import type { AreaBlock, Hours, LivingBlock, LivingCompare, PopulationGrid, PopulationTrades, StationBlock, TradeBlock } from '../_lib/types.ts';

import type { Db } from './dbx';
const hasTable = async (db: Db, name: string) => !!(await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
const meta = async (db: Db, k: string) => { const r = (await db.prepare('SELECT value FROM meta WHERE key=?').get(k)); return r ? JSON.parse(r.value) : null; };

const SLOTS: [string, string][] = [['t00', '0~6시'], ['t06', '6~11시'], ['t11', '11~14시'], ['t14', '14~17시'], ['t17', '17~21시'], ['t21', '21~24시']];
/** 업종 대분류: CS1 외식, CS2 서비스, CS3 소매 */
const isFoodOrRetail = (code: string) => code.startsWith('CS1') || code.startsWith('CS3');

async function tradeBlock(db: Db, link: any): Promise<TradeBlock | null> {
  if (!link?.trade_code) return null;
  const area = (await db.prepare('SELECT * FROM trade_area WHERE code=?').get(link.trade_code));
  const q = (await db.prepare('SELECT MAX(quarter) q FROM trade_area_store WHERE code=?').get(link.trade_code))?.q;
  if (!area || !q) return null;
  const stores: any[] = (await db.prepare('SELECT ind_code, ind_name, stores, open_n, close_n FROM trade_area_store WHERE code=? AND quarter=? AND stores>0 ORDER BY stores DESC, ind_code')
    .all(link.trade_code, q));
  const total = stores.reduce((s, r) => s + r.stores, 0);
  if (!total) return null;
  const sq = (await db.prepare('SELECT MAX(quarter) q FROM trade_area_sales WHERE code=?').get(link.trade_code))?.q ?? null;
  const sales: any[] = sq ? (await db.prepare('SELECT * FROM trade_area_sales WHERE code=? AND quarter=?').all(link.trade_code, sq)) : [];
  const sum = (k: string) => sales.reduce((s, r) => s + (r[k] || 0), 0);
  const amount = sum('amount');
  let yoy: number | null = null;
  if (sq && amount > 0) {
    const prevQ = `${Number(sq.slice(0, 4)) - 1}${sq.slice(4)}`;
    const prev = (await db.prepare('SELECT SUM(amount) a FROM trade_area_sales WHERE code=? AND quarter=?').get(link.trade_code, prevQ))?.a;
    if (prev > 0) yoy = amount / prev - 1;
  }
  const top = stores.slice(0, AREA_RULES.mixTop);
  const mix = top.map((r) => ({ name: r.ind_name, share: r.stores / total }));
  const rest = 1 - mix.reduce((s, m) => s + m.share, 0);
  if (rest > 0.0005) mix.push({ name: '그 외', share: rest });
  const salesBy = new Map(sales.map((r) => [r.ind_code, r.amount as number]));
  const slot = amount > 0 ? SLOTS.map(([k, label]) => ({ label, share: sum(k) / amount })).sort((a, b) => b.share - a.share)[0] : null;
  const pop = (await db.prepare('SELECT * FROM trade_area_pop WHERE code=? AND workers IS NOT NULL ORDER BY quarter DESC LIMIT 1').get(link.trade_code));
  const ix = (await db.prepare('SELECT change_name FROM trade_area_pop WHERE code=? AND change_name IS NOT NULL ORDER BY quarter DESC LIMIT 1').get(link.trade_code));
  const pct = async (metric: string) => (await db.prepare("SELECT top_pct FROM area_percentile WHERE target='trade' AND key=? AND metric=?").get(link.trade_code, metric))?.top_pct ?? null;
  const ageTotal = ['a10', 'a20', 'a30', 'a40', 'a50', 'a60'].reduce((s, k) => s + sum(k), 0);
  return {
    code: area.code, name: area.name, kind: area.kind, basis: link.trade_basis, distM: link.trade_dist_m,
    quarter: q,
    salesMonthly: amount > 0 ? Math.round(amount / 3) : null, salesYoy: yoy, salesTopPct: (await pct('sales')),
    stores: total,
    openRate: stores.reduce((s, r) => s + r.open_n, 0) / total, closeRate: stores.reduce((s, r) => s + r.close_n, 0) / total,
    changeName: ix?.change_name ?? null,
    mix,
    rows: top.map((r) => {
      const a = salesBy.get(r.ind_code);
      return { name: r.ind_name, stores: r.stores, perStore: a && r.stores >= AREA_RULES.minStoresForSales ? Math.round(a / r.stores / 3) : null };
    }),
    foodRetailShare: stores.filter((r) => isFoodOrRetail(r.ind_code)).reduce((s, r) => s + r.stores, 0) / total,
    peakSlot: slot && slot.share > 0 ? slot : null,
    weekdayShare: amount > 0 ? sum('weekday') / amount : null,
    ages: ageTotal > 0 ? topAgePair({ a20: sum('a20'), a30: sum('a30'), a40: sum('a40'), a50: sum('a50'), a60: sum('a60'), a10: sum('a10') }) : null,
    workers: pop?.workers ?? null, workersTopPct: (await pct('workers')),
    workersQuarter: pop?.workers_json ? JSON.parse(pop.workers_json).quarter ?? null : null,
  };
}

function hoursOf(rows: any[]): number[] | null {
  if (!rows.length) return null;
  const out = new Array(24).fill(0);
  const seen = new Set<number>();
  for (const r of rows) { out[r.hour] += r.pop; seen.add(r.hour); }
  return seen.size === 24 ? out.map((v: number) => Math.round(v)) : null;
}

/** 최근 4주 (기획서 12-4 '최근 1개월'). 표마다 가장 최근 주를 기준으로 그 앞 3주까지 */
async function recentWeeks(db: Db, table: string): Promise<string[]> {
  // 격자 표는 226만 행이라 DISTINCT 가 느리다(다른 요청까지 줄을 세운다). 수집 때 적어 둔 최근 4주를 먼저 쓴다
  if (table === 'living_grid_w') {
    const w = (await meta(db, 'living_ref_weeks')) as string[] | null;
    if (w?.length) return w.slice(0, AREA_RULES.livingWeeks);
  }
  return (await db.prepare(`SELECT DISTINCT week FROM ${table} ORDER BY week DESC LIMIT ${AREA_RULES.livingWeeks}`).all()).map((r: any) => r.week);
}

async function livingBlock(db: Db, link: any): Promise<LivingBlock | null> {
  if (!link) return null;
  // 격자(약 750m)는 평일과 주말이 모두 있을 때만 쓴다. 그 전에는 행정동 단위
  let scope: 'grid' | 'dong' = 'grid';
  let wd: number[] | null = null, we: number[] | null = null;
  let days = { wd: 0, we: 0 };
  const cells: string[] = link.cells_json ? JSON.parse(link.cells_json) : [];
  const gw = (await hasTable(db, 'living_grid_w')) ? (await recentWeeks(db, 'living_grid_w')) : [];
  if (cells.length && gw.length) {
    const ph = cells.map(() => '?').join(','), wph = gw.map(() => '?').join(',');
    // 칸마다 하루 평균을 낸 뒤 9칸을 더한다
    const rows = async (dt: string) => (await db.prepare(
      `SELECT hour, SUM(s / d) pop FROM (SELECT cell, hour, SUM(pop_sum) s, SUM(days) d FROM living_grid_w
         WHERE cell IN (${ph}) AND week IN (${wph}) AND daytype=? GROUP BY cell, hour) GROUP BY hour`).all(...cells, ...gw, dt));
    const d = (await db.prepare(`SELECT daytype, MAX(n) n FROM (SELECT cell, daytype, hour, SUM(days) n FROM living_grid_w
         WHERE cell IN (${ph}) AND week IN (${wph}) GROUP BY cell, daytype, hour) GROUP BY daytype`).all(...cells, ...gw));
    days = { wd: d.find((x: any) => x.daytype === 'wd')?.n ?? 0, we: d.find((x: any) => x.daytype === 'we')?.n ?? 0 };
    if (days.wd > 0 && days.we > 0) { wd = hoursOf((await rows('wd'))); we = hoursOf((await rows('we'))); }
  }
  const dw = (await hasTable(db, 'living_dong_w')) ? (await recentWeeks(db, 'living_dong_w')) : [];
  const dongRows = async (dt: string) => {
    const wph = dw.map(() => '?').join(',');
    return (await db.prepare(`SELECT hour, SUM(pop_sum) / SUM(days) pop, GROUP_CONCAT(ages_json, '|') ages FROM living_dong_w
       WHERE adong_code=? AND week IN (${wph}) AND daytype=? GROUP BY hour`).all(link.adong_code, ...dw, dt));
  };
  if (!wd || !we) {
    if (!link.adong_code || !dw.length) return null;
    scope = 'dong';
    const wph = dw.map(() => '?').join(',');
    const d = (await db.prepare(`SELECT daytype, MAX(n) n FROM (SELECT daytype, hour, SUM(days) n FROM living_dong_w
       WHERE adong_code=? AND week IN (${wph}) GROUP BY daytype, hour) GROUP BY daytype`).all(link.adong_code, ...dw));
    days = { wd: d.find((x: any) => x.daytype === 'wd')?.n ?? 0, we: d.find((x: any) => x.daytype === 'we')?.n ?? 0 };
    wd = hoursOf((await dongRows('wd')));
    we = hoursOf((await dongRows('we')));
  }
  if (!wd) return null;
  // 연령대는 행정동 평일 낮 기준 (격자는 3명 이하 값이 가려져 있다)
  let ages: Record<string, number> | null = null;
  if (link.adong_code && dw.length) {
    for (const r of (await dongRows('wd'))) {
      if (!(AREA_RULES.dayHours as readonly number[]).includes(r.hour) || !r.ages) continue;
      for (const part of String(r.ages).split('|')) {
        const a = JSON.parse(part);
        ages = ages ?? {};
        for (const k of Object.keys(a)) ages[k] = (ages[k] ?? 0) + a[k];
      }
    }
  }
  const peakHour = wd.indexOf(Math.max(...wd));
  const wdDay = dayMean(wd), weDay = dayMean(we);
  const weeks = scope === 'grid' ? gw : dw;
  const oldest = weeks[weeks.length - 1];
  const log = (await db.prepare('SELECT MIN(period) a, MAX(period) b FROM area_ingest_log WHERE dataset=? AND period >= ?')
    .get(scope === 'grid' ? 'living_grid' : 'living_dong', oldest ?? '0'));
  return {
    scope, period: log?.a ? `${log.a}~${log.b}` : null, days,
    weekday: wd, weekend: we, peakHour, peakPop: wd[peakHour],
    dayNight: dayNightRatio(wd), weekdayWeekend: wdDay != null && weDay ? wdDay / weDay : null,
    ages: ages ? topAgePair(ages) : null,
    compare: scope === 'grid' ? (await livingCompare(db, link)) : null,
  };
}

/* ── 유동인구 비교 (기획서 12-13) ── */
async function refHours(db: Db, scope: string): Promise<{ wd: Hours; we: Hours } | null> {
  const rows: any[] = (await db.prepare('SELECT daytype, hour, avg FROM living_ref WHERE scope=?').all(scope));
  const out = { wd: new Array(24).fill(NaN), we: new Array(24).fill(NaN) };
  for (const r of rows) (out as any)[r.daytype][r.hour] = Math.round(r.avg);
  return out.wd.every(Number.isFinite) && out.we.every(Number.isFinite) ? out : null;
}
async function refQ(db: Db, scope: string): Promise<{ wd: number[][]; we: number[][] }> {
  const out = { wd: Array.from({ length: 24 }, () => [] as number[]), we: Array.from({ length: 24 }, () => [] as number[]) };
  for (const r of (await db.prepare('SELECT daytype, hour, q_json FROM living_ref WHERE scope=? AND q_json IS NOT NULL').all(scope)) as any[]) {
    (out as any)[r.daytype][r.hour] = JSON.parse(r.q_json);
  }
  return out;
}
const CELL_HA = 6.25;   // 250m 격자 1칸 = 6.25ha
/** 상권 한 곳의 시각별 1ha당 인구와 배수 (지도와 같은 값) */
async function tradeHours(db: Db, code: string) {
  const rows: any[] = (await db.prepare('SELECT daytype, hour, per_ha, multiple FROM trade_living WHERE code=?').all(code));
  if (!rows.length) return null;
  const o = { wd: new Array(24).fill(null), we: new Array(24).fill(null), wdMult: new Array(24).fill(null), weMult: new Array(24).fill(null) };
  for (const r of rows) { (o as any)[r.daytype][r.hour] = r.per_ha; (o as any)[`${r.daytype}Mult`][r.hour] = r.multiple; }
  return o;
}
const distM = (lat1: number, lng1: number, lat2: number, lng2: number) =>
  Math.hypot((lat2 - lat1) * 111_000, (lng2 - lng1) * 111_000 * Math.cos((lat1 * Math.PI) / 180));
/** 큰 상권(발달상권, 관광특구)을 먼저 고르고, 모자라면 가까운 순으로 채운다 */
const BIG_TRADE = new Set(['발달상권', '관광특구']);

async function livingCompare(db: Db, link: any): Promise<LivingCompare | null> {
  if (!(await hasTable(db, 'living_ref')) || !(await hasTable(db, 'living_cell'))) return null;
  const seoul = (await refHours(db, 'seoul9'));
  if (!seoul) return null;
  const adong: string | null = link.adong_code ?? null;
  const guCode = adong ? adong.slice(0, 5) : null;
  const gu = guCode ? (await refHours(db, `gu9:${guCode}`)) : null;
  const dong = adong ? (await refHours(db, `dong9:${adong}`)) : null;
  const b = (await db.prepare('SELECT lat, lng, dong_name FROM building WHERE id=?').get(link.building_id));
  const dongName = adong ? (await db.prepare('SELECT adong_name FROM trade_area WHERE adong_code=? AND adong_name IS NOT NULL LIMIT 1').get(adong))?.adong_name : null;
  // 가까운 상권: 지도(상권 영역 레이어)와 같은 상권 값 (1ha당 인구, 배수). 라벨 위치까지 1km 안
  let nearby: LivingCompare['nearby'] = [];
  if (b && (await hasTable(db, 'trade_living')) && (await hasTable(db, 'trade_area_geom'))) {
    const R = AREA_RULES.pop.nearbyTradeM;
    const dLat = R / 111_000, dLng = R / (111_000 * Math.cos((b.lat * Math.PI) / 180));
    const own = (await hasTable(db, 'building_trade')) ? (await db.prepare('SELECT code FROM building_trade WHERE building_id=?').get(link.building_id))?.code ?? null : null;
    const cand = ((await db.prepare(`SELECT code, name, kind, label_lat lat, label_lng lng FROM trade_area_geom
        WHERE label_lat BETWEEN ? AND ? AND label_lng BETWEEN ? AND ? AND code IS NOT ?`).all(b.lat - dLat, b.lat + dLat, b.lng - dLng, b.lng + dLng, own)) as any[])
      .map((t) => ({ ...t, d: distM(b.lat, b.lng, t.lat, t.lng) }))
      .filter((t) => t.d <= R)
      .sort((x, y) => Number(BIG_TRADE.has(y.kind)) - Number(BIG_TRADE.has(x.kind)) || x.d - y.d);
    for (const t of cand) {
      if (nearby.length >= AREA_RULES.pop.nearbyTradeN) break;
      const v = (await tradeHours(db, t.code));
      if (v) nearby.push({ name: t.name, distM: Math.round(t.d / 10) * 10, ...v });
    }
    nearby = nearby.sort((x, y) => x.distM - y.distM);
  }
  const s1 = (await refHours(db, 'seoul1'));
  return {
    seoulPerHa: s1 ? { wd: s1.wd.map((v) => v / CELL_HA), we: s1.we.map((v) => v / CELL_HA) } : { wd: seoul.wd.map((v) => v / (9 * CELL_HA)), we: seoul.we.map((v) => v / (9 * CELL_HA)) },
    seoul, seoulQ: (await refQ(db, 'seoul9')),
    gu: gu && guCode ? { name: SEOUL_GU.find((g) => g.code === guCode)?.name ?? '', ...gu } : null,
    dong: dong ? { name: dongName ?? b?.dong_name ?? '', ...dong } : null,
    nearby,
  };
}

/** GET /areas/population-grid — 지도 범위 안 격자의 시각별 인구 (1칸), 서울 상업지 1칸 평균과 분위값 */
export async function queryPopulationGrid(db: Db, b: { swLat: number; swLng: number; neLat: number; neLng: number }, daytype: 'wd' | 'we'): Promise<PopulationGrid> {
  const empty: PopulationGrid = { daytype, period: null, seoul: [], seoulQ: [], cells: [], truncated: false };
  if (!(await hasTable(db, 'grid_geo')) || !(await hasTable(db, 'living_ref'))) return empty;
  const ref = (await refHours(db, 'seoul1'));
  if (!ref) return empty;
  const max = AREA_RULES.pop.maxGridCells;
  // 상권 안 격자만 (상권 밖 주거지, 공원 등은 칠하지 않는다). 상권 경계가 아직 없으면 모든 격자
  const inTrade = (await hasTable(db, 'trade_cell_w')) && !!(await db.prepare('SELECT 1 FROM trade_cell_w LIMIT 1').get());
  const geo: any[] = (await db.prepare(`SELECT g.cell, g.poly FROM grid_geo g WHERE g.n>=? AND g.s<=? AND g.e>=? AND g.w<=?
      ${inTrade ? 'AND EXISTS (SELECT 1 FROM trade_cell_w t WHERE t.cell=g.cell)' : ''} ORDER BY g.cell LIMIT ?`)
    .all(b.swLat, b.neLat, b.swLng, b.neLng, max + 1));
  const truncated = geo.length > max;
  const list = geo.slice(0, max);
  const pop = new Map<string, number[]>();
  const other = new Map<string, number[]>();
  const otherDt = daytype === 'wd' ? 'we' : 'wd';
  const DAY = new Set<number>(AREA_RULES.dayHours);
  for (let i = 0; i < list.length; i += 500) {
    const part = list.slice(i, i + 500);
    const rows: any[] = (await db.prepare(`SELECT cell, daytype, hour, pop FROM living_cell WHERE cell IN (${part.map(() => '?').join(',')})`)
      .all(...part.map((g) => g.cell)));
    for (const r of rows) {
      if (r.daytype === daytype) {
        let a = pop.get(r.cell);
        if (!a) { a = new Array(24).fill(0); pop.set(r.cell, a); }
        a[r.hour] = Math.round(r.pop);
      } else if (r.daytype === otherDt && DAY.has(r.hour)) {
        const a = other.get(r.cell) ?? [];
        a.push(r.pop); other.set(r.cell, a);
      }
    }
  }
  const weeks = (await meta(db, 'living_ref_weeks')) as string[] | null;
  const log = weeks?.length ? (await db.prepare("SELECT MIN(period) a, MAX(period) b FROM area_ingest_log WHERE dataset='living_grid' AND period >= ?").get(weeks[weeks.length - 1])) : null;
  return {
    daytype, period: log?.a ? `${log.a}~${log.b}` : null,
    seoul: ref[daytype], seoulQ: (await refQ(db, 'seoul1'))[daytype],
    cells: list.filter((g) => pop.has(g.cell)).map((g) => {
      const o = other.get(g.cell);
      return { id: g.cell, poly: JSON.parse(g.poly), pop: pop.get(g.cell)!, otherDayMean: o?.length ? o.reduce((x, y) => x + y, 0) / o.length : null };
    }),
    truncated,
  };
}

/** GET /areas/population-trade — 지도 범위 안 상권 영역 (캔버스 C-21). 24시간 치를 한 번에 */
export async function queryPopulationTrades(db: Db, b: { swLat: number; swLng: number; neLat: number; neLng: number }, daytype: 'wd' | 'we'): Promise<PopulationTrades> {
  const empty: PopulationTrades = { daytype, period: null, seoulPerHa: [], trades: [], truncated: false };
  if (!(await hasTable(db, 'trade_area_geom')) || !(await hasTable(db, 'trade_living'))) return empty;
  const ref = (await refHours(db, 'seoul1'));
  if (!ref) return empty;
  const max = AREA_RULES.pop.maxTrades;
  const geo: any[] = (await db.prepare('SELECT * FROM trade_area_geom WHERE n>=? AND s<=? AND e>=? AND w<=? ORDER BY area_m2 DESC, code LIMIT ?')
    .all(b.swLat, b.neLat, b.swLng, b.neLng, max + 1));
  const list = geo.slice(0, max);
  if (!list.length) return { ...empty, seoulPerHa: ref[daytype].map((v) => v / CELL_HA) };
  const ph = list.map(() => '?').join(',');
  const codes = list.map((g) => g.code);
  const vals = new Map<string, any[]>();
  for (const r of (await db.prepare(`SELECT * FROM trade_living WHERE code IN (${ph})`).all(...codes)) as any[]) {
    const a = vals.get(r.code) ?? []; a.push(r); vals.set(r.code, a);
  }
  const counts = new Map<string, number>();
  if ((await hasTable(db, 'building_trade'))) {
    for (const r of (await db.prepare(`SELECT t.code, COUNT(*) n FROM building_trade t JOIN building b ON b.id=t.building_id
        WHERE t.code IN (${ph}) AND b.last_deal_amount IS NOT NULL AND b.kind IN ('nls','office','mixed','land') GROUP BY t.code`).all(...codes)) as any[]) counts.set(r.code, r.n);
  }
  const DAY = AREA_RULES.dayHours as readonly number[];
  const otherDt = daytype === 'wd' ? 'we' : 'wd';
  const dayMean = (rows: any[], dt: string) => {
    const xs = rows.filter((r) => r.daytype === dt && DAY.includes(r.hour)).map((r) => r.per_ha);
    return xs.length === DAY.length ? xs.reduce((x, y) => x + y, 0) / xs.length : null;
  };
  const weeks = (await meta(db, 'living_ref_weeks')) as string[] | null;
  const log = weeks?.length ? (await db.prepare("SELECT MIN(period) a, MAX(period) b FROM area_ingest_log WHERE dataset='living_grid' AND period >= ?").get(weeks[weeks.length - 1])) : null;
  return {
    daytype, period: log?.a ? `${log.a}~${log.b}` : null,
    seoulPerHa: ref[daytype].map((v) => Math.round((v / CELL_HA) * 10) / 10),
    trades: list.map((g) => {
      const rows = vals.get(g.code) ?? [];
      const at = (k: string) => { const a = new Array(24).fill(null); for (const r of rows) if (r.daytype === daytype) a[r.hour] = r[k]; return a; };
      return {
        code: g.code, name: g.name, kind: g.kind, poly: JSON.parse(g.poly), label: [g.label_lat, g.label_lng] as [number, number],
        perHa: at('per_ha'), mult: at('multiple'), top: at('top_pct'),
        dayMean: dayMean(rows, daytype), otherDayMean: dayMean(rows, otherDt), buildings: counts.get(g.code) ?? 0,
      };
    }),
    truncated: geo.length > max,
  };
}

async function stationBlocks(db: Db, link: any): Promise<StationBlock[]> {
  const list: { name: string; dist: number }[] = link?.stations_json ? JSON.parse(link.stations_json) : [];
  return Promise.all(list.map(async (s) => {
    const st = (await db.prepare('SELECT * FROM subway_stat WHERE name=?').get(s.name));
    const info = (await db.prepare('SELECT lines FROM subway_station WHERE name=?').get(s.name));
    const pct = (await db.prepare("SELECT top_pct FROM area_percentile WHERE target='station' AND key=? AND metric='daily'").get(s.name))?.top_pct ?? null;
    const ratio = (a: number | null | undefined, b: number | null | undefined) => (a != null && b != null && b > 0 ? a / b : null);
    return {
      name: s.name.endsWith('역') ? s.name : `${s.name}역`, lines: info?.lines ? JSON.parse(info.lines) : [],
      distM: s.dist, within: s.dist <= AREA_RULES.finance.stationRadiusM,
      dailyAvg: st?.daily_avg != null ? Math.round(st.daily_avg) : null, topPct: pct,
      amRide: st?.am_ride ?? null, amAlight: st?.am_alight ?? null,
      amRatio: ratio(st?.am_alight, st?.am_ride), pmRatio: ratio(st?.pm_ride, st?.pm_alight),
      weekdayWeekend: ratio(st?.weekday_avg, st?.weekend_avg),
      yoy: st?.yoy ?? null, series: st?.monthly_json ? JSON.parse(st.monthly_json) : [],
    };
  }));
}

/** 주변 상권 블록에서 금융 지점(요청 때 카카오로 센다)과 그에 따른 결론을 뺀 나머지. 미리 계산해 표에 넣어 두는 단위 */
export type AreaCore = { block: Omit<AreaBlock, 'conclusion' | 'finance'>; m: Omit<AreaMetrics, 'securities' | 'banks'> };

/** 수집해 둔 통계에서 바로 계산한다 (조회 40여 번). 매일 수집 끝의 build_area_summary 가 건물마다 불러 표에 저장한다 */
export async function computeArea(db: Db, buildingId: number): Promise<AreaCore | null> {
  if (!(await db.prepare('SELECT 1 FROM building WHERE id=?').get(buildingId))) return null;
  const ready = (await hasTable(db, 'building_area_link'));
  const link = ready ? (await db.prepare('SELECT * FROM building_area_link WHERE building_id=?').get(buildingId)) : null;
  const trade = ready ? (await tradeBlock(db, link)) : null;
  const living = ready ? (await livingBlock(db, link)) : null;
  const stations = ready ? (await stationBlocks(db, link)) : [];
  const near = stations[0] ?? null;
  const st = ready ? (await db.prepare('SELECT period, hourly_ym FROM subway_stat LIMIT 1').get()) : null;
  return {
    m: {
      dayNight: living?.dayNight ?? null,
      amAlightRatio: near?.amRatio ?? null,
      stationWithin: stations.length ? stations.some((s) => s.within) : null,
      stationTopPct: near?.topPct ?? null,
      foodRetailShare: trade?.foodRetailShare ?? null,
      workersTopPct: trade?.workersTopPct ?? null,
      incomeTopPct: trade ? ((await db.prepare("SELECT top_pct FROM area_percentile WHERE target='trade' AND key=? AND metric='income'").get(trade.code))?.top_pct ?? null) : null,
    },
    block: {
      builtAt: (await meta(db, 'area_built_at')),
      trade, living,
      subway: { period: st?.period ?? null, hourlyYm: st?.hourly_ym ?? null, stations },
    },
  };
}

/* ── 미리 계산한 요약 표 (2026-12-08) ─────────────────────────────────────────
   building_area_summary(key, json)
     · b{건물 id}  건물마다 한 행: 조건 판정용 숫자, 건물마다 다른 값(거리 등), 아래 조각들의 열쇠
     · h{해시}     여러 건물이 같이 쓰는 조각 (상권, 유동인구, 구·동 평균, 가까운 상권, 역). 같은 내용은 한 번만 저장한다
     · g0          모든 건물이 같이 쓰는 서울 기준값
   화면은 이 표만 읽는다 (조회 2번). 그 건물 행이 아직 없으면(새로 들어온 건물, 다음 수집 전까지) pending 으로 내려주고
   화면은 "다음 업데이트 때 반영돼요"를 보여준다. 요약을 만드는 원자료 표는 로컬 office.db 에만 있다 (Supabase 에는 올리지 않는다) */
export const SUMMARY_TABLE = 'building_area_summary';
export const SUMMARY_DDL = `CREATE TABLE IF NOT EXISTS ${SUMMARY_TABLE}(key TEXT PRIMARY KEY, json TEXT NOT NULL)`;
const SHARED_KEYS = ['seoulPerHa', 'seoul', 'seoulQ'] as const;
/* 건물 행은 배열로 짧게 적는다 (건물 15만 곳 × 행 크기가 곧 DB 용량이다. 2026-12-09):
     [ 판정 숫자 조각, 기준일 조각, 상권, 유동인구, 역들 ]
       상권     = [조각, basis, distM] 또는 0
       유동인구 = [조각, 비교] 또는 0,  비교 = [구 조각|0, 동 조각|0, [[가까운 상권 조각, distM], ...]] 또는 0
       역들     = [[조각, distM, 500m 안이면 1], ...]
   판정 숫자(m)와 기준일(builtAt 등)도 같은 상권·격자·역을 쓰는 건물끼리 같아서 조각으로 뺀다 */
type Packed = [
  m: string, c: string,
  trade: [ref: string, basis: unknown, distM: unknown] | 0,
  living: [ref: string, compare: [gu: string | 0, dong: string | 0, nearby: [ref: string, distM: number][]] | 0] | 0,
  stations: [ref: string, distM: number, within: 0 | 1][],
];
/** 저장용으로 나눈다. put 은 조각을 넣고 열쇠를 돌려준다 (같은 내용이면 같은 열쇠) */
export function packArea(core: AreaCore, put: (json: string) => string): { row: Packed; global: string | null } {
  const { trade, living, subway } = core.block as any;
  const piece = (o: any) => put(JSON.stringify(o));
  let global: string | null = null;
  let lv: Packed[3] = 0;
  if (living) {
    const { compare, ...rest } = living;
    let cmp: [string | 0, string | 0, [string, number][]] | 0 = 0;
    if (compare) {
      const g: any = {};
      for (const k of SHARED_KEYS) g[k] = compare[k];
      global = JSON.stringify(g);
      cmp = [compare.gu ? piece(compare.gu) : 0, compare.dong ? piece(compare.dong) : 0,
        compare.nearby.map(({ distM: d, ...v }: any) => [piece(v), d] as [string, number])];
    }
    lv = [piece(rest), cmp];
  }
  let tr: Packed[2] = 0;
  if (trade) { const { basis, distM: d, ...rest } = trade; tr = [piece(rest), basis, d]; }
  return {
    global,
    row: [
      piece(core.m), piece({ builtAt: core.block.builtAt, period: subway.period, hourlyYm: subway.hourlyYm }), tr, lv,
      subway.stations.map(({ distM: d, within, ...v }: any) => [piece(v), d, within ? 1 : 0] as [string, number, 0 | 1]),
    ],
  };
}
/** 나눠 둔 것을 원래 모양(열 순서까지)으로 되돌린다 */
function unpackArea(row: Packed, get: (key: string) => any): AreaCore | null {
  const need = (k: string) => { const v = get(k); if (v === undefined) throw new Error('missing'); return v; };
  try {
    if (!Array.isArray(row)) return null;   // 예전 모양의 행. 다음 수집이 새로 쓴다
    const [mRef, cRef, tr, lv, sts] = row;
    const c = need(cRef);
    let trade: any = null;
    if (tr) { const t = need(tr[0]); trade = { code: t.code, name: t.name, kind: t.kind, basis: tr[1], distM: tr[2], ...t }; }
    let living: any = null;
    if (lv) {
      const cmp = lv[1];
      living = {
        ...need(lv[0]),
        compare: cmp ? {
          ...need('g0'), gu: cmp[0] ? need(cmp[0]) : null, dong: cmp[1] ? need(cmp[1]) : null,
          nearby: cmp[2].map(([ref, d]) => { const v = need(ref); return { name: v.name, distM: d, ...v }; }),
        } : null,
      };
    }
    const stations = sts.map(([ref, d, w]) => { const v = need(ref); return { name: v.name, lines: v.lines, distM: d, within: !!w, ...v }; });
    return { m: need(mRef), block: { builtAt: c.builtAt, trade, living, subway: { period: c.period, hourlyYm: c.hourlyYm, stations } } };
  } catch { return null; }   // 조각이 빠져 있으면 '다음 업데이트 때 반영'으로 내려간다
}
const refsOf = (row: Packed): string[] => (!Array.isArray(row) ? [] : [
  row[0], row[1], ...(row[2] ? [row[2][0]] : []), ...row[4].map((s) => s[0]),
  ...(row[3] ? [row[3][0], ...(row[3][1] ? ['g0', row[3][1][0], row[3][1][1], ...row[3][1][2].map((n) => n[0])] : [])] : []),
].filter((k): k is string => !!k));

const summaryReady = new WeakMap<Db, { ok: boolean; at: number }>();
const globalPart = new WeakMap<Db, { v: unknown; at: number }>();
/** 요약 표가 있는지. 5분에 한 번만 확인한다 */
async function hasSummary(db: Db): Promise<boolean> {
  let r = summaryReady.get(db);
  if (!r || Date.now() - r.at > 300_000) { r = { ok: await hasTable(db, SUMMARY_TABLE), at: Date.now() }; summaryReady.set(db, r); }
  return r.ok;
}
async function readSummary(db: Db, buildingId: number): Promise<AreaCore | null> {
  if (db.kind !== 'pg' && !(await hasSummary(db))) return null;
  const own = await db.prepare(`SELECT json FROM ${SUMMARY_TABLE} WHERE key=?`).get(`b${buildingId}`);
  if (!own) return null;
  const row = JSON.parse(own.json) as Packed;
  const parts = new Map<string, any>();
  // 서울 기준값(g0, 약 35KB)은 모든 건물이 같아 5분 동안 기억해 둔다 (DB 에서 매번 받아 오지 않는다)
  const g = globalPart.get(db);
  if (g && Date.now() - g.at < 300_000) parts.set('g0', g.v);
  const keys = [...new Set(refsOf(row))].filter((k) => !parts.has(k));
  if (keys.length) {
    for (const p of await db.prepare(`SELECT key, json FROM ${SUMMARY_TABLE} WHERE key IN (${keys.map(() => '?').join(',')})`).all(...keys)) parts.set(p.key, JSON.parse(p.json));
  }
  if (keys.includes('g0') && parts.has('g0')) globalPart.set(db, { v: parts.get('g0'), at: Date.now() });
  return unpackArea(row, (k) => parts.get(k));
}

export async function queryArea(db: Db, buildingId: number, finance: AreaBlock['finance']): Promise<AreaBlock | null> {
  if (!(buildingId > 0)) return null;
  // 요약 표가 있으면 그 표만 읽는다. 표에 아직 없는 건물은 바로 계산하지 않고 '다음 업데이트 때 반영'으로 내려준다 (2026-12-08 대표 결정).
  // Supabase 에는 요약을 만드는 원자료 표가 없다. 요약 표 자체가 없는 로컬 DB(예전 파일, 시험용)만 바로 계산한다
  const summary = db.kind === 'pg' || (await hasSummary(db));
  const core = summary ? (await readSummary(db, buildingId)) : (await computeArea(db, buildingId));
  if (!core) {
    if (!summary || !(await db.prepare('SELECT 1 FROM building WHERE id=?').get(buildingId))) return null;
    const none = { dayNight: null, amAlightRatio: null, stationWithin: null, stationTopPct: null, foodRetailShare: null, workersTopPct: null, incomeTopPct: null };
    return {
      builtAt: null, pending: true, trade: null, living: null, subway: { period: null, hourlyYm: null, stations: [] }, finance,
      conclusion: conclude({ ...none, securities: finance.available ? finance.securities : null, banks: finance.available ? finance.banks : null }),
    };
  }
  const m: AreaMetrics = {
    ...core.m,
    securities: finance.available ? finance.securities : null,
    banks: finance.available ? finance.banks : null,
  };
  const { builtAt, trade, living, subway } = core.block;
  return { builtAt, conclusion: conclude(m), trade, living, subway, finance };
}

/** 지도 범위 안 지하철역. 역 이름에 '역'을 붙여 내려준다 */
export async function queryStations(db: Db, b: { swLat: number; swLng: number; neLat: number; neLng: number }) {
  if (!(await hasTable(db, 'subway_station'))) return [];
  return (await db.prepare('SELECT name, lines, lat, lng FROM subway_station WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ? ORDER BY name LIMIT 60')
    .all(b.swLat, b.neLat, b.swLng, b.neLng))
    .map((r: any) => ({ name: r.name.endsWith('역') ? r.name : `${r.name}역`, lines: JSON.parse(r.lines), lat: r.lat, lng: r.lng }));
}
