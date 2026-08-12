/* ==========================================================================
   단계 전환 소요기간 — 클라이언트에서도 읽는 잎 모듈
   생성: python scripts/redev/build_stage_stats.py

   _data/index.ts 로 합치지 않는다. 거기서는 valuation.ts → better-sqlite3 가
   딸려 오고, 'use client' 컴포넌트가 그걸 import 하면 브라우저 번들이 fs 를
   찾다가 빌드가 깨진다.
   ========================================================================== */
import raw from './stage_durations.json';
import type { BizType } from '../_lib/constants';
import type { StageDuration } from '../_lib/stage';

export interface StageDurationDoc {
  source: string;
  sample_zones: number;
  note: string;
  unit: string;
  /** 소스에 이력이 있는 유형만 들어 있다 — 재개발·재건축 */
  transitions: Partial<Record<BizType, Record<string, StageDuration>>>;
}

export const STAGE_DURATIONS = raw as unknown as StageDurationDoc;

/** 오늘을 'YY.MM.DD' 로 — stage.ts 는 순수 함수라 시간을 밖에서 받는다 */
export function todayYYMMDD(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getFullYear() % 100)}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}
