/* ==========================================================================
   숫자 표기 (기획서 3-6). 금액은 원 단위 정수로 받고, 억과 만 표기는 여기서 바꾼다.
     · 대지 평당가: 1억 이상이면 억 소수 2자리(1.19억), 미만이면 만(8,620만)
     · 임대료: 평당 18만, 월 9,200만, 월 3억 5,667만
     · 수익률: 소수 1자리
     · 범위: 180억 ~ 212억
     · 날짜: 11월 28일, 25년 10월, 핀은 25.10
   ========================================================================== */
import { M2_PER_PY } from './constants.ts';

const EOK = 100_000_000;
const MAN = 10_000;
const comma = (n: number) => Math.round(n).toLocaleString('ko-KR');
const trim = (s: string) => (s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s);

/** 거래금액·추정가: 190억, 9.2억, 8,500만 */
export function won(v: number | null | undefined): string | null {
  if (v == null || !Number.isFinite(v)) return null;
  const a = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (a >= 10_000 * EOK) return `${sign}${trim((a / (10_000 * EOK)).toFixed(1))}조`;
  if (a >= 100 * EOK) return `${sign}${comma(a / EOK)}억`;
  if (a >= EOK) return `${sign}${trim((a / EOK).toFixed(1))}억`;   // 13-7: 100억 미만은 소수 1자리, 100억 이상은 정수
  return `${sign}${comma(a / MAN)}만`;
}

/** 대지 평당가: 1.19억, 8,620만 */
export function ppy(v: number | null | undefined): string | null {
  if (v == null || !Number.isFinite(v)) return null;
  if (v >= EOK) return `${(v / EOK).toFixed(2)}억`;
  return `${comma(v / MAN)}만`;
}

/** 평당 월세: 18만, 19.7만 */
export function rentPpy(v: number | null | undefined, digits = 1): string | null {
  if (v == null || !Number.isFinite(v)) return null;
  return `${trim((v / MAN).toFixed(digits))}만`;
}

/** 월 금액: 9,200만, 3억 5,667만, 12억 (1억 이상은 억과 만으로 나눠 적는다. 2026-12-09 대표 지시) */
export function monthly(v: number | null | undefined): string | null {
  if (v == null || !Number.isFinite(v)) return null;
  const sign = v < 0 ? '-' : '';
  const man = Math.round(Math.abs(v) / MAN);
  if (man < 10_000) return `${sign}${comma(man)}만`;
  const eok = Math.floor(man / 10_000), rest = man % 10_000;
  return `${sign}${comma(eok)}억${rest ? ` ${comma(rest)}만` : ''}`;
}

export const range = (lo: string | null, hi: string | null) => (lo && hi ? `${lo} ~ ${hi}` : null);

/** 수익률: 5.6% (소수 1자리, 음수는 -1.8%) */
export function pct(v: number | null | undefined, digits = 1): string | null {
  if (v == null || !Number.isFinite(v)) return null;
  const r = Number(v.toFixed(digits));
  return `${(Object.is(r, -0) ? 0 : r).toFixed(digits)}%`;
}

export const py = (m2: number | null | undefined) => (m2 == null ? null : m2 / M2_PER_PY);
/** 면적: 157.1평 */
export function pyText(m2: number | null | undefined): string | null {
  const v = py(m2);
  return v == null ? null : `${v.toLocaleString('ko-KR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}평`;
}

/** 202510 → '25년 10월' */
export function ymText(ym: number | null | undefined): string | null {
  if (!ym) return null;
  return `${String(Math.floor(ym / 100)).slice(2)}년 ${ym % 100}월`;
}
/** 202510 → '25.10' (핀) */
export function ymPin(ym: number | null | undefined): string | null {
  if (!ym) return null;
  return `${String(Math.floor(ym / 100)).slice(2)}.${String(ym % 100).padStart(2, '0')}`;
}
/** '2026-11-28' → '11월 28일' */
export function mdText(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${Number(m[2])}월 ${Number(m[3])}일` : null;
}
/** '2026-11-28' → '11월' */
export function monthText(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})/.exec(iso);
  return m ? `${Number(m[2])}월` : null;
}
/** '1990-06-15' → '1990년 6월' */
export function yearMonthText(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})/.exec(iso);
  return m ? `${m[1]}년 ${Number(m[2])}월` : null;
}
export function ageYears(iso: string | null | undefined, today: Date = new Date()): number | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  let a = today.getFullYear() - Number(m[1]);
  if (today.getMonth() + 1 < Number(m[2]) || (today.getMonth() + 1 === Number(m[2]) && today.getDate() < Number(m[3]))) a -= 1;
  return Math.max(0, a);
}
/** 거리: 120m, 1.2km */
export function distText(m: number): string {
  return m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`;
}
/** 입력칸 숫자: '9,200' / '2.68' */
export function inputNumber(v: number | null, digits = 0): string {
  if (v == null || !Number.isFinite(v)) return '';
  return digits === 0 ? comma(v) : trim(v.toFixed(digits));
}
/** 입력 문자열 → 숫자. 숫자가 아니면 null */
export function parseNumber(s: string): number | null {
  const t = s.replace(/,/g, '').trim();
  if (!t || !/^-?\d*\.?\d+$|^-?\d+\.$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
