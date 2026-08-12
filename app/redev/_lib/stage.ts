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
  /** current 노드에만 — "14개월째 진행 중 · 서울 중앙값 44개월" */
  pace: string;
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

/** stage_durations.json 의 한 전환 (단위: 개월) */
export interface StageDuration {
  n: number; median: number; mean: number; p25: number; p75: number;
}

export interface BuildOptions {
  /** 권리산정기준일 — '대상지선정' 노드 아래 캡션 뱃지 */
  rightsBaseDate?: string | null;
  /**
   * 'YY.MM.DD'. 오늘을 주입받는다 — 이 모듈은 순수 함수라야 node --test 로
   * 단독 실행되고, 시간에 따라 테스트 결과가 흔들리면 안 된다.
   */
  today?: string;
  /** 이 구역 사업유형의 '이전→다음' 전환별 소요기간. 없으면 페이스를 말하지 않는다 */
  durations?: Record<string, StageDuration> | null;
  /** 표본이 이보다 적은 전환은 말하지 않는다 */
  minSamples?: number;
}

/** 표본이 이만큼은 돼야 "서울 중앙값" 이라고 말할 수 있다 */
export const PACE_MIN_SAMPLES = 20;

/**
 * current 노드의 페이스 문구.
 * 경과 개월과 서울 중앙값은 서로 독립이다 — 날짜만 있고 통계가 없거나(신통·모아처럼
 * 소스에 이력이 없는 유형) 그 반대여도 있는 쪽만 말한다.
 *
 * 중앙값을 쓴다. 평균은 2000년대 초 지정 후 십수 년 멈췄다 재개된 구역들이 끌어올려
 * 실측에서 중앙값의 2~9배까지 벌어진다 (정비구역지정→추진위승인 중앙값 8 vs 평균 73).
 */
function paceOf(
  track: readonly string[],
  i: number,
  date: string | null | undefined,
  opts: BuildOptions,
): string {
  const parts: string[] = [];

  if (date && opts.today) {
    const m = monthsBetween(date, opts.today);
    if (m >= 1) parts.push(`${fmtGap(m)}째 진행 중`);
  }

  const next = track[i + 1];
  const stat = next ? opts.durations?.[`${track[i]}→${next}`] : undefined;
  if (stat && stat.n >= (opts.minSamples ?? PACE_MIN_SAMPLES)) {
    parts.push(`서울 중앙값 ${stat.median}개월`);
  }
  return parts.join(' · ');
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
    // 트랙 밖 상태는 다음 노드가 정해지지 않아 비교할 전환이 없다
    pace: '',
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

    const pace = isCurrent ? paceOf(track, i, doneDates.get(label) ?? cur.date, opts) : '';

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
      pace,
    });

    if (auxAfter === i) steps.push(mkAux());
  }

  const progressed = curOnTrack ? curIdx + 1 : doneUpTo + 1;
  return { steps, summary: `${progressed} / ${total}단계`, progressed, total };
}
