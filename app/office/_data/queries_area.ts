/* ==========================================================================
   주변 상권 조회 (기획서 12-9) — GET /buildings/{id}/area
   수집해 둔 공공 통계만 읽는다. 금융 지점 개수는 호출부가 넣어 준다 (카카오는 요청 때 부른다).
   숫자가 없는 지역은 지어내지 않는다. 그 영역은 null 로 내려가고 화면은 '자료 없음'을 보여준다.
   ========================================================================== */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { conclude, dayMean, dayNightRatio, topAgePair, type AreaMetrics } from '../_lib/area.ts';
import { AREA_RULES } from '../_lib/constants.ts';
import type { AreaBlock, LivingBlock, StationBlock, TradeBlock } from '../_lib/types.ts';

type Db = any;
const hasTable = (db: Db, name: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
const meta = (db: Db, k: string) => { const r = db.prepare('SELECT value FROM meta WHERE key=?').get(k); return r ? JSON.parse(r.value) : null; };

const SLOTS: [string, string][] = [['t00', '0~6시'], ['t06', '6~11시'], ['t11', '11~14시'], ['t14', '14~17시'], ['t17', '17~21시'], ['t21', '21~24시']];
/** 업종 대분류: CS1 외식, CS2 서비스, CS3 소매 */
const isFoodOrRetail = (code: string) => code.startsWith('CS1') || code.startsWith('CS3');

function tradeBlock(db: Db, link: any): TradeBlock | null {
  if (!link?.trade_code) return null;
  const area = db.prepare('SELECT * FROM trade_area WHERE code=?').get(link.trade_code);
  const q = db.prepare('SELECT MAX(quarter) q FROM trade_area_store WHERE code=?').get(link.trade_code)?.q;
  if (!area || !q) return null;
  const stores: any[] = db.prepare('SELECT ind_code, ind_name, stores, open_n, close_n FROM trade_area_store WHERE code=? AND quarter=? AND stores>0 ORDER BY stores DESC')
    .all(link.trade_code, q);
  const total = stores.reduce((s, r) => s + r.stores, 0);
  if (!total) return null;
  const sq = db.prepare('SELECT MAX(quarter) q FROM trade_area_sales WHERE code=?').get(link.trade_code)?.q ?? null;
  const sales: any[] = sq ? db.prepare('SELECT * FROM trade_area_sales WHERE code=? AND quarter=?').all(link.trade_code, sq) : [];
  const sum = (k: string) => sales.reduce((s, r) => s + (r[k] || 0), 0);
  const amount = sum('amount');
  let yoy: number | null = null;
  if (sq && amount > 0) {
    const prevQ = `${Number(sq.slice(0, 4)) - 1}${sq.slice(4)}`;
    const prev = db.prepare('SELECT SUM(amount) a FROM trade_area_sales WHERE code=? AND quarter=?').get(link.trade_code, prevQ)?.a;
    if (prev > 0) yoy = amount / prev - 1;
  }
  const top = stores.slice(0, AREA_RULES.mixTop);
  const mix = top.map((r) => ({ name: r.ind_name, share: r.stores / total }));
  const rest = 1 - mix.reduce((s, m) => s + m.share, 0);
  if (rest > 0.0005) mix.push({ name: '그 외', share: rest });
  const salesBy = new Map(sales.map((r) => [r.ind_code, r.amount as number]));
  const slot = amount > 0 ? SLOTS.map(([k, label]) => ({ label, share: sum(k) / amount })).sort((a, b) => b.share - a.share)[0] : null;
  const pop = db.prepare('SELECT * FROM trade_area_pop WHERE code=? AND workers IS NOT NULL ORDER BY quarter DESC LIMIT 1').get(link.trade_code);
  const ix = db.prepare('SELECT change_name FROM trade_area_pop WHERE code=? AND change_name IS NOT NULL ORDER BY quarter DESC LIMIT 1').get(link.trade_code);
  const pct = (metric: string) => db.prepare("SELECT top_pct FROM area_percentile WHERE target='trade' AND key=? AND metric=?").get(link.trade_code, metric)?.top_pct ?? null;
  const ageTotal = ['a10', 'a20', 'a30', 'a40', 'a50', 'a60'].reduce((s, k) => s + sum(k), 0);
  return {
    code: area.code, name: area.name, kind: area.kind, basis: link.trade_basis, distM: link.trade_dist_m,
    quarter: q,
    salesMonthly: amount > 0 ? Math.round(amount / 3) : null, salesYoy: yoy, salesTopPct: pct('sales'),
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
    workers: pop?.workers ?? null, workersTopPct: pct('workers'),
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

function livingBlock(db: Db, link: any): LivingBlock | null {
  if (!link) return null;
  // 격자(약 750m)는 평일과 주말이 모두 쌓였을 때만 쓴다. 그 전에는 행정동 단위
  let scope: 'grid' | 'dong' = 'grid';
  let wd: number[] | null = null, we: number[] | null = null;
  let days = { wd: 0, we: 0 };
  const cells: string[] = link.cells_json ? JSON.parse(link.cells_json) : [];
  if (cells.length) {
    const ph = cells.map(() => '?').join(',');
    const rows = (dt: string) => db.prepare(`SELECT hour, SUM(pop_sum / days) pop FROM living_pop_grid WHERE cell IN (${ph}) AND daytype=? GROUP BY hour`).all(...cells, dt);
    const d = db.prepare(`SELECT daytype, MAX(days) n FROM living_pop_grid WHERE cell IN (${ph}) GROUP BY daytype`).all(...cells);
    days = { wd: d.find((x: any) => x.daytype === 'wd')?.n ?? 0, we: d.find((x: any) => x.daytype === 'we')?.n ?? 0 };
    if (days.wd > 0 && days.we > 0) { wd = hoursOf(rows('wd')); we = hoursOf(rows('we')); }
  }
  if (!wd || !we) {
    if (!link.adong_code) return null;
    scope = 'dong';
    const rows = (dt: string) => db.prepare('SELECT hour, pop_sum / days pop FROM living_pop_dong WHERE adong_code=? AND daytype=?').all(link.adong_code, dt);
    const d = db.prepare('SELECT daytype, MAX(days) n FROM living_pop_dong WHERE adong_code=? GROUP BY daytype').all(link.adong_code);
    days = { wd: d.find((x: any) => x.daytype === 'wd')?.n ?? 0, we: d.find((x: any) => x.daytype === 'we')?.n ?? 0 };
    wd = hoursOf(rows('wd'));
    we = hoursOf(rows('we'));
  }
  if (!wd) return null;
  // 연령대는 행정동 평일 낮 기준 (격자는 3명 이하 값이 가려져 있다)
  let ages: Record<string, number> | null = null;
  if (link.adong_code) {
    for (const r of db.prepare("SELECT hour, ages_json FROM living_pop_dong WHERE adong_code=? AND daytype='wd'").all(link.adong_code)) {
      if (!(AREA_RULES.dayHours as readonly number[]).includes(r.hour) || !r.ages_json) continue;
      const a = JSON.parse(r.ages_json);
      ages = ages ?? {};
      for (const k of Object.keys(a)) ages[k] = (ages[k] ?? 0) + a[k];
    }
  }
  const peakHour = wd.indexOf(Math.max(...wd));
  const wdDay = dayMean(wd), weDay = dayMean(we);
  const log = db.prepare("SELECT MIN(period) a, MAX(period) b FROM area_ingest_log WHERE dataset=?").get(scope === 'grid' ? 'living_grid' : 'living_dong');
  return {
    scope, period: log?.a ? `${log.a}~${log.b}` : null, days,
    weekday: wd, weekend: we, peakHour, peakPop: wd[peakHour],
    dayNight: dayNightRatio(wd), weekdayWeekend: wdDay != null && weDay ? wdDay / weDay : null,
    ages: ages ? topAgePair(ages) : null,
  };
}

function stationBlocks(db: Db, link: any): StationBlock[] {
  const list: { name: string; dist: number }[] = link?.stations_json ? JSON.parse(link.stations_json) : [];
  return list.map((s) => {
    const st = db.prepare('SELECT * FROM subway_stat WHERE name=?').get(s.name);
    const info = db.prepare('SELECT lines FROM subway_station WHERE name=?').get(s.name);
    const pct = db.prepare("SELECT top_pct FROM area_percentile WHERE target='station' AND key=? AND metric='daily'").get(s.name)?.top_pct ?? null;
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
  });
}

export function queryArea(db: Db, buildingId: number, finance: { available: boolean; securities: number | null; banks: number | null }): AreaBlock | null {
  if (!db.prepare('SELECT 1 FROM building WHERE id=?').get(buildingId)) return null;
  const ready = hasTable(db, 'building_area_link');
  const link = ready ? db.prepare('SELECT * FROM building_area_link WHERE building_id=?').get(buildingId) : null;
  const trade = ready ? tradeBlock(db, link) : null;
  const living = ready ? livingBlock(db, link) : null;
  const stations = ready ? stationBlocks(db, link) : [];
  const near = stations[0] ?? null;
  const st = ready ? db.prepare('SELECT period, hourly_ym FROM subway_stat LIMIT 1').get() : null;
  const m: AreaMetrics = {
    dayNight: living?.dayNight ?? null,
    amAlightRatio: near?.amRatio ?? null,
    stationWithin: stations.length ? stations.some((s) => s.within) : null,
    stationTopPct: near?.topPct ?? null,
    foodRetailShare: trade?.foodRetailShare ?? null,
    workersTopPct: trade?.workersTopPct ?? null,
    incomeTopPct: trade ? (db.prepare("SELECT top_pct FROM area_percentile WHERE target='trade' AND key=? AND metric='income'").get(trade.code)?.top_pct ?? null) : null,
    securities: finance.available ? finance.securities : null,
    banks: finance.available ? finance.banks : null,
  };
  return {
    builtAt: meta(db, 'area_built_at'),
    conclusion: conclude(m),
    trade, living,
    subway: { period: st?.period ?? null, hourlyYm: st?.hourly_ym ?? null, stations },
    finance,
  };
}
