/* ==========================================================================
   유동인구 비교 (기획서 12-13) — 서울 상업지 평균의 몇 배, 상위 몇 %. DB 를 모르는 순수 함수.
   ========================================================================== */
import { AREA_RULES } from './constants.ts';

export type DayType = 'wd' | 'we';

/** 배수 → 5단계 (0: 0.5배 미만 … 4: 4배 이상) */
export function popLevel(multiple: number): number {
  const L = AREA_RULES.pop.levels;
  let i = 0;
  while (i < L.length && multiple >= L[i]) i++;
  return i;
}

/** 분위값 101개(0~100%)에서 v 가 '상위 몇 %' 인지. 분위값이 없으면 null */
export function topPctOf(q: number[] | undefined | null, v: number | null | undefined): number | null {
  if (!q || q.length < 2 || v == null || !Number.isFinite(v)) return null;
  // v 보다 작은 분위값 개수 = 하위 몇 %
  let lo = 0, hi = q.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (q[m] < v) lo = m + 1; else hi = m; }
  const below = (lo / (q.length - 1)) * 100;
  return Math.max(0, Math.min(100, Math.round((100 - below) * 10) / 10));
}

export const multipleOf = (v: number | null | undefined, ref: number | null | undefined): number | null =>
  v != null && ref != null && ref > 0 ? v / ref : null;

/** 배수 표기: 소수 1자리 (2.6배). 10배 이상은 정수 */
export const timesText = (x: number) => (x >= 10 ? x.toFixed(0) : x.toFixed(1));

/** 시간대별 차트 아래 한 줄: 하루 종일 많은지/적은지, 차이가 가장 큰 시간대 */
export function diffSummary(area: number[], ref: number[]): { side: 'above' | 'below' | 'mixed'; from: number; to: number } | null {
  if (area.length !== 24 || ref.length !== 24) return null;
  const d = area.map((v, h) => v - ref[h]);
  const side = d.every((x) => x >= 0) ? 'above' : d.every((x) => x <= 0) ? 'below' : 'mixed';
  let peak = 0;
  for (let h = 1; h < 24; h++) if (Math.abs(d[h]) > Math.abs(d[peak])) peak = h;
  if (d[peak] === 0) return null;
  // 가장 큰 차이의 85% 이상인 이웃 시간을 이어 붙인다
  const near = (h: number) => Math.sign(d[h]) === Math.sign(d[peak]) && Math.abs(d[h]) >= Math.abs(d[peak]) * 0.85;
  let from = peak, to = peak;
  while (from > 0 && near(from - 1)) from--;
  while (to < 23 && near(to + 1)) to++;
  return { side, from, to: to + 1 };
}

/** 낮과 밤 비율 (12-4 와 같은 시간 구분) */
export function dayNight(hours: number[] | null | undefined): number | null {
  if (!hours || hours.length !== 24) return null;
  const avg = (hs: readonly number[]) => hs.reduce((s, h) => s + hours[h], 0) / hs.length;
  const night = avg(AREA_RULES.nightHours);
  return night > 0 ? avg(AREA_RULES.dayHours) / night : null;
}
