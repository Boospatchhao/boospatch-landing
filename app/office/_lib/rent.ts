/* ==========================================================================
   임대료 블록 계산 (기획서 4-3). DB 를 모르는 순수 함수 — 서버가 조사 행을 넣어 준다.
     층별 평당 월세 : 이 건물 실계약 → 없으면 임대 호가 → 그것도 없으면 반경 500m 같은 층 조사값 중앙값
     층별 범위      : 같은 표본의 하위 25% ~ 상위 25%
     근거 배지      : 실계약 / 호가 / 주변 평균 / 공공 통계, 조사일이 6개월을 넘으면 '6개월 지남'
     현장조사가 없는 층은 공공 통계(한국부동산원 상권별 층별 임대료)로 채운다 (기획서 13-6)
     건물 전체 임대 수입 = 층별 (평당 월세 × 층 면적)의 합 × (1 − 공실률)
   데이터가 없으면 숫자를 만들지 않는다. 0 이 아니라 null.
   ========================================================================== */
import { M2_PER_PY, RENT } from './constants.ts';
import type { FloorBand, RentBasis, RentBlock, RentRow } from './types.ts';

export interface SurveyRow {
  buildingId: number; band: FloorBand; rentPpy: number | null;
  basis: 'contract' | 'asking'; surveyDate: string; method: string | null;
}
export interface FloorRow { gb: 'B' | 'G'; no: number; area: number | null }
export interface PublicRentRow { band: FloorBand; rentPpy: number; region: string; quarter: string; distM?: number }

export const BANDS: FloorBand[] = ['B', '1', '2', '3+'];
export const bandOf = (gb: 'B' | 'G', no: number): FloorBand => (gb === 'B' ? 'B' : no <= 1 ? '1' : no === 2 ? '2' : '3+');

export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}
const median = (xs: number[]) => quantile([...xs].sort((a, b) => a - b), 0.5);

export function isStale(surveyDate: string, today: Date): boolean {
  const d = new Date(`${surveyDate}T00:00:00`);
  const limit = new Date(today.getFullYear(), today.getMonth() - RENT.staleMonths, today.getDate());
  return d < limit;
}

/** 건물에 있는 층 구분. 층별개요가 없으면 층수로 추정한다 */
export function bandsOfBuilding(floors: FloorRow[], floorsUp: number | null, floorsDown: number | null): FloorBand[] {
  const set = new Set<FloorBand>();
  for (const f of floors) set.add(bandOf(f.gb, f.no));
  if (!floors.length) {
    if ((floorsDown ?? 0) > 0) set.add('B');
    if ((floorsUp ?? 0) >= 1) set.add('1');
    if ((floorsUp ?? 0) >= 2) set.add('2');
    if ((floorsUp ?? 0) >= 3) set.add('3+');
  }
  return BANDS.filter((b) => set.has(b));
}

export function buildRentBlock(args: {
  buildingId: number;
  floors: FloorRow[]; floorsUp: number | null; floorsDown: number | null;
  own: SurveyRow[];          // 이 건물 조사
  nearby: SurveyRow[];       // 반경 500m 다른 건물 조사
  vacancy: number | null;    // 0.112 = 11.2%
  today: Date;
  publicRent?: PublicRentRow[];   // 가까운 상권의 공공 통계 층별 임대료
}): RentBlock {
  const { floors, own, nearby, vacancy, today } = args;
  const valid = (s: SurveyRow) => s.rentPpy != null && s.rentPpy > 0;
  const ownV = own.filter(valid), nearV = nearby.filter(valid);
  const bands = bandsOfBuilding(floors, args.floorsUp, args.floorsDown);
  const latest = (xs: SurveyRow[]) => [...xs].sort((a, b) => (a.surveyDate < b.surveyDate ? 1 : -1))[0];

  const rows: RentRow[] = [];
  for (const band of bands.length ? bands : BANDS) {
    const ownContract = ownV.filter((s) => s.band === band && s.basis === 'contract');
    const ownAsking = ownV.filter((s) => s.band === band && s.basis === 'asking');
    const nearContract = nearV.filter((s) => s.band === band && s.basis === 'contract');
    let pick: { value: number; basis: RentBasis; date: string; own: boolean } | null = null;
    if (ownContract.length) {
      const s = latest(ownContract);
      pick = { value: s.rentPpy!, basis: 'contract', date: s.surveyDate, own: true };
    } else if (ownAsking.length) {
      const s = latest(ownAsking);
      pick = { value: s.rentPpy!, basis: 'asking', date: s.surveyDate, own: false };
    } else if (nearContract.length) {
      pick = { value: median(nearContract.map((s) => s.rentPpy!)), basis: 'nearby', date: latest(nearContract).surveyDate, own: false };
    } else {
      const pub = (args.publicRent ?? []).find((p) => p.band === band);
      if (pub) pick = { value: pub.rentPpy, basis: 'public', date: '', own: false };
    }
    if (!pick) continue;
    // 범위는 같은 층 구분의 실계약 표본(이 건물 + 주변)에서. 표본이 3건 미만이면 범위를 내지 않는다
    const sample = [...ownContract, ...nearContract].map((s) => s.rentPpy!).sort((a, b) => a - b);
    const hasRange = sample.length >= 3;
    rows.push({
      band, rentPpy: Math.round(pick.value),
      lo: hasRange ? Math.round(quantile(sample, 0.25)) : null,
      hi: hasRange ? Math.round(quantile(sample, 0.75)) : null,
      basis: pick.basis, stale: pick.date ? isStale(pick.date, today) : false, own: pick.own, sampleN: sample.length,
    });
  }

  // 건물 전체 임대 수입: 모든 층 구분에 값이 있고 층 면적을 알 때만
  let income: number | null = null;
  const areaByBand = new Map<FloorBand, number>();
  for (const f of floors) if (f.area) areaByBand.set(bandOf(f.gb, f.no), (areaByBand.get(bandOf(f.gb, f.no)) ?? 0) + f.area);
  if (rows.length && areaByBand.size && [...areaByBand.keys()].every((b) => rows.some((r) => r.band === b))) {
    const gross = rows.reduce((sum, r) => sum + r.rentPpy * ((areaByBand.get(r.band) ?? 0) / M2_PER_PY), 0);
    income = Math.round(gross * (vacancy != null ? 1 - vacancy : 1));
  }

  const all = [...ownV, ...nearV];
  const last = all.length ? latest(all) : null;
  const ownBands = new Set(ownV.filter((s) => s.basis === 'contract').map((s) => s.band));
  return {
    state: !rows.length ? 'none' : rows.some((r) => r.own) ? 'own' : rows.every((r) => r.basis === 'public') ? 'public' : 'nearby',
    rows,
    ownContractBands: ownBands.size,
    nearbyContractN: new Set(nearV.filter((s) => s.basis === 'contract').map((s) => s.buildingId)).size,
    nearbyAskingN: nearV.filter((s) => s.basis === 'asking').length,
    lastSurveyDate: last?.surveyDate ?? null,
    lastSurveyMethod: last?.method ?? null,
    monthlyIncome: income,
    vacancy, vacancyApplied: income != null && vacancy != null,
    bases: (['contract', 'asking', 'nearby', 'public'] as RentBasis[]).filter((b) => rows.some((r) => r.basis === b)),
    publicSource: rows.some((r) => r.basis === 'public') && args.publicRent?.length
      ? { region: args.publicRent[0].region, quarter: args.publicRent[0].quarter, ...(args.publicRent[0].distM != null ? { distM: args.publicRent[0].distM } : {}) } : null,
  };
}
