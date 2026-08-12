/* ==========================================================================
   표시 포맷 유틸 — 억/만원·면적·상대시간
   ========================================================================== */

/** 7.9 → '7.9억' */
export function eok(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined) return '—';
  return `${v.toFixed(digits)}억`;
}

/** [3.2, 3.8] → '3.2~3.8억' */
export function eokBand(b: [number, number] | null | undefined): string {
  if (!b) return '—';
  return `${b[0].toFixed(1)}~${b[1].toFixed(1)}억`;
}

/** 13600(만원/평) → '1.36억/평' */
export function ppy(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  return `${(v / 10000).toFixed(2).replace(/0$/, '')}억/평`;
}

/** 13600(만원/평) → '1.36억' (라벨에 '대지평당' 이 이미 붙는 자리) */
export function ppyShort(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  return `${(v / 10000).toFixed(2).replace(/0$/, '')}억`;
}

/** 41000 → '4.1만㎡' */
export function areaM2(v: number | null | undefined, estimated = false): string {
  if (v === null || v === undefined) return '—';
  return `${estimated ? '약 ' : ''}${(v / 10000).toFixed(1)}만㎡`;
}

export function persons(v: number | null | undefined): string {
  return v === null || v === undefined ? '—' : `${v.toLocaleString('ko-KR')}명`;
}

export function households(v: number | null | undefined): string {
  return v === null || v === undefined ? '—' : `${v.toLocaleString('ko-KR')}세대`;
}

/** ISO → 지금 기준 경과 시간(시). 배너 노출 판단용 */
export function hoursSince(iso: string, now = Date.now()): number {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((now - t) / 3_600_000));
}

/** 실거래 물건 스펙 한 줄: '전용 9.2평 · 대지지분 5.8평' */
export function tradeSpec(exclusivePy: number | null, landSharePy: number | null): string {
  const parts: string[] = [];
  if (exclusivePy !== null) parts.push(`전용 ${exclusivePy}평`);
  if (landSharePy !== null) parts.push(`대지지분 ${landSharePy}평`);
  return parts.join(' · ');
}

/** 매물 정보 한 줄: '전용 12.4평 · 3층 · 사용승인 2016 · 상도동 24**' */
export function listingInfo(
  exclusivePy: number | null, floor: string | null,
  approvalYear: number | null, jibunMasked: string, landSharePy: number | null,
): string {
  const parts: string[] = [];
  if (exclusivePy !== null) parts.push(`전용 ${exclusivePy}평`);
  else if (landSharePy !== null) parts.push(`대지 ${landSharePy}평`);
  if (floor) parts.push(floor);
  if (approvalYear !== null) parts.push(`사용승인 ${approvalYear}`);
  parts.push(jibunMasked);
  return parts.join(' · ');
}
