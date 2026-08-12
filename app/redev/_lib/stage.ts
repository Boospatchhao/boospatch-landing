/* ==========================================================================
   StageTimeline 순수 로직 (기획서 v1.3 §5)
   - 값 import 없음(타입만) → node --test 로 단독 실행 가능
   ========================================================================== */
import type { ZoneProgress } from './types';

export type StepDot = 'done' | 'current' | 'future' | 'diamond';

export interface TimelineStep {
  label: string;
  /** 트랙 밖 보조 마커 여부 (다이아몬드) */
  aux: boolean;
  dot: StepDot;
  isCurrent: boolean;
  date: string;
  /** 아래로 이어지는 연결선이 완료(검정)인지 */
  lineDone: boolean;
  /** 마지막 스텝이면 연결선 미표시 */
  last: boolean;
  /** 직전 완료 노드와의 경과기간 (2년 이상일 때만) */
  gapText: string;
  /** 노드 하단 캡션 뱃지 (권리산정기준일 등) */
  caption: string;
}

export interface TimelineResult {
  steps: TimelineStep[];
  /** "4 / 8단계" */
  summary: string;
  /** 진행한 노드 수 */
  progressed: number;
  total: number;
}

/** 'YY.MM.DD' → 개월 단위 정수 */
function months(d: string): number {
  const a = d.split('.');
  return (2000 + Number(a[0])) * 12 + Number(a[1]);
}

export function monthsBetween(d1: string, d2: string): number {
  return months(d2) - months(d1);
}

export function fmtGap(m: number): string {
  const y = Math.floor(m / 12);
  const mm = m % 12;
  return y > 0 ? `${y}년${mm ? ` ${mm}개월` : ''}` : `${mm}개월`;
}

/** 경과년수 표기 임계 — 기획서 §5: date 차이 ≥ 2년일 때만 노출 */
const GAP_MIN_MONTHS = 24;

export interface BuildOptions {
  /** 권리산정기준일 — '대상지선정' 노드 아래 캡션 뱃지 */
  rightsBaseDate?: string | null;
}

/**
 * 트랙 + 진행상황 → 렌더 가능한 스텝 배열.
 * - current_status.label 이 트랙에 있으면 해당 노드가 current
 * - 트랙에 없으면(OFF_TRACK_STATUS) 마지막 완료 노드 뒤에 다이아몬드 보조 마커
 * - 완료가 하나도 없으면 첫 노드 앞에 다이아몬드 보조 마커
 */
export function buildTimeline(
  track: readonly string[],
  progress: ZoneProgress,
  opts: BuildOptions = {},
): TimelineResult {
  const doneDates = new Map<string, string | null>();
  for (const c of progress.completed) doneDates.set(c.stage, c.date);

  const cur = progress.current_status;
  const curIdx = track.indexOf(cur.label);
  const curOnTrack = curIdx >= 0;

  // done = completed 에 있고 current 노드가 아닌 것
  const isDone = (i: number) => doneDates.has(track[i]) && i !== curIdx;
  let doneUpTo = -1;
  for (let i = 0; i < track.length; i++) if (isDone(i)) doneUpTo = i;

  const auxAfter = curOnTrack ? null : doneUpTo; // -1 이면 트랙 진입 전
  const total = track.length;

  const mkAux = (): TimelineStep => ({
    label: cur.label,
    aux: true,
    dot: 'diamond',
    isCurrent: true,
    date: cur.date ?? '',
    lineDone: false,
    last: false,
    gapText: '',
    caption: '',
  });

  const steps: TimelineStep[] = [];
  if (auxAfter === -1) steps.push(mkAux());

  for (let i = 0; i < total; i++) {
    const label = track[i];
    const done = isDone(i);
    const isCurrent = i === curIdx;
    const last = i === total - 1 && auxAfter !== i;

    let gapText = '';
    if (done || isCurrent) {
      const prev = i > 0 ? doneDates.get(track[i - 1]) : null;
      const here = doneDates.get(label) ?? (isCurrent ? cur.date : null);
      if (prev && here) {
        const m = monthsBetween(prev, here);
        if (m >= GAP_MIN_MONTHS) gapText = `${fmtGap(m)} 소요`;
      }
    }

    const caption =
      label === '대상지선정' && opts.rightsBaseDate
        ? `권리산정기준일 ${opts.rightsBaseDate}`
        : '';

    steps.push({
      label,
      aux: false,
      dot: done ? 'done' : isCurrent ? 'current' : 'future',
      isCurrent,
      date: (done || isCurrent) ? (doneDates.get(label) ?? cur.date ?? '') : '',
      lineDone: i < doneUpTo || (i === doneUpTo && (curIdx === i + 1 || auxAfter === i)),
      last,
      gapText,
      caption,
    });

    if (auxAfter === i) steps.push(mkAux());
  }

  const progressed = curOnTrack ? curIdx + 1 : doneUpTo + 1;
  return { steps, summary: `${progressed} / ${total}단계`, progressed, total };
}
