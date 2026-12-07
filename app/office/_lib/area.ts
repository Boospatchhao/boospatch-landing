/* ==========================================================================
   주변 상권·입지 결론 (기획서 12-7). DB 를 모르는 순수 함수.
   · 점수, 등급, 신호등을 만들지 않는다. 사실 기준의 충족 여부만 낸다
   · 자료가 없어 판정할 수 없는 조건은 'na' 로 두고 분모에서 뺀다
   · "어울리지 않는다"는 식의 부정 결론은 만들지 않는다
   · 업종별 조건 묶음을 더할 수 있게, 조건은 목록으로 돌려준다 (지금은 금융 지점 하나)
   ========================================================================== */
import { AREA_RULES } from './constants.ts';

/** 판정에 쓰는 숫자. 없으면 null */
export interface AreaMetrics {
  dayNight: number | null;          // 주간(09~18시) 평균 ÷ 야간(19~08시) 평균
  amAlightRatio: number | null;     // 출근 시간 하차 ÷ 승차 (가장 가까운 역)
  stationWithin: boolean | null;    // 500m 안에 역이 있는지
  stationTopPct: number | null;     // 가까운 역의 일평균 승하차, 서울 역 중 상위 %
  foodRetailShare: number | null;   // 외식 + 소매 점포 비중 (0~1)
  workersTopPct: number | null;     // 상권 직장인구, 서울 상권 중 상위 %
  incomeTopPct: number | null;      // 월평균 소득, 서울 상위 %
  securities: number | null;        // 반경 500m 증권사 수
  banks: number | null;             // 반경 500m 은행 수
}

export type LocationType = 'office' | 'station' | 'residential' | 'mixed';

/** 입지 유형: 위에서부터 처음 맞는 것. 판정에 쓸 숫자가 하나도 없으면 null */
export function locationType(m: AreaMetrics): LocationType | null {
  const T = AREA_RULES.type;
  const have = (v: number | null): v is number => v != null && Number.isFinite(v);
  if (!have(m.dayNight) && !have(m.amAlightRatio) && !have(m.stationTopPct)) return null;
  if (have(m.dayNight) && have(m.amAlightRatio) && m.dayNight >= T.office.dayNightMin && m.amAlightRatio >= T.office.amAlightRatioMin) return 'office';
  if (have(m.stationTopPct) && have(m.foodRetailShare) && m.stationTopPct <= T.station.stationTopPctMax && m.foodRetailShare >= T.station.foodRetailShareMin) return 'station';
  if (have(m.dayNight) && have(m.amAlightRatio) && m.dayNight < T.residential.dayNightMax && m.amAlightRatio < T.residential.amAlightRatioMax) return 'residential';
  return 'mixed';
}

export type ConditionKey = 'workers' | 'daytime' | 'income' | 'station' | 'cluster';
export type ConditionState = 'met' | 'unmet' | 'na';
export interface Condition { key: ConditionKey; state: ConditionState }

const state = (ok: boolean | null): ConditionState => (ok == null ? 'na' : ok ? 'met' : 'unmet');

/** 금융 지점 조건 5개 */
export function financeConditions(m: AreaMetrics): Condition[] {
  const F = AREA_RULES.finance;
  const cluster = m.securities == null && m.banks == null ? null
    : (m.securities ?? 0) >= F.securitiesMin || (m.banks ?? 0) >= F.banksMin;
  // 역 접근성: 500m 안에 역이 없으면 해당 안 됨. 역은 있는데 승하차 자료가 없으면 자료 없음
  const station = m.stationWithin == null ? null
    : !m.stationWithin ? false
      : m.stationTopPct == null ? null : m.stationTopPct <= F.stationTopPctMax;
  return [
    { key: 'workers', state: state(m.workersTopPct == null ? null : m.workersTopPct <= F.workersTopPctMax) },
    { key: 'daytime', state: state(m.dayNight == null ? null : m.dayNight >= F.dayNightMin) },
    { key: 'income', state: state(m.incomeTopPct == null ? null : m.incomeTopPct <= F.incomeTopPctMax) },
    { key: 'station', state: state(station) },
    { key: 'cluster', state: state(cluster) },
  ];
}

export interface Conclusion {
  type: LocationType | null;
  conditions: Condition[];
  met: number;        // 해당하는 조건 수
  total: number;      // 판정할 수 있었던 조건 수 (자료 없음 제외)
  bonus: boolean;     // 4개 이상이면 한 줄을 더 붙인다
}
export function conclude(m: AreaMetrics): Conclusion {
  const conditions = financeConditions(m);
  const met = conditions.filter((c) => c.state === 'met').length;
  const total = conditions.filter((c) => c.state !== 'na').length;
  return { type: locationType(m), conditions, met, total, bonus: met >= AREA_RULES.finance.bonusLineMin };
}

/** 시간대별 인구에서 주간·야간 비율, 평일·주말 비율 */
export function dayNightRatio(hours: number[] | null): number | null {
  if (!hours || hours.length !== 24) return null;
  const avg = (hs: readonly number[]) => hs.reduce((s, h) => s + hours[h], 0) / hs.length;
  const night = avg(AREA_RULES.nightHours);
  return night > 0 ? avg(AREA_RULES.dayHours) / night : null;
}
export function dayMean(hours: number[] | null): number | null {
  if (!hours || hours.length !== 24) return null;
  return AREA_RULES.dayHours.reduce((s, h) => s + hours[h], 0) / AREA_RULES.dayHours.length;
}

/** 연령대 비중에서 이웃한 두 연령대 중 가장 큰 묶음: '30~40대 58%' */
export function topAgePair(ages: Record<string, number>): { label: string; share: number } | null {
  const order: [string, string][] = [['a20', '20'], ['a30', '30'], ['a40', '40'], ['a50', '50'], ['a60', '60']];
  const total = Object.values(ages).reduce((s, v) => s + (v || 0), 0);
  if (!(total > 0)) return null;
  let best: { label: string; share: number } | null = null;
  for (let i = 0; i < order.length - 1; i++) {
    const share = ((ages[order[i][0]] || 0) + (ages[order[i + 1][0]] || 0)) / total;
    if (!best || share > best.share) best = { label: `${order[i][1]}~${order[i + 1][1]}대`, share };
  }
  return best;
}
