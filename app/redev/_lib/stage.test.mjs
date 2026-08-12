/* StageTimeline 단위 테스트 (기획서 v1.3 §5 — 3케이스)
   실행: npm run test:redev  (node --test, Node 22+ 타입 스트리핑) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline } from './stage.ts';

const SINTONG = ['대상지선정','기획완료','정비구역지정','추진위승인','조합설립','사업시행인가','관리처분','착공'];

/* ── 케이스 1: 트랙 위 current (상도14 · 사업시행인가) ───────────────── */
test('트랙 위 current — 해당 노드가 current, 이전 노드는 done', () => {
  const { steps, summary, progressed } = buildTimeline(SINTONG, {
    completed: [
      { stage: '대상지선정', date: '21.12.28' },
      { stage: '기획완료', date: '23.05.11' },
      { stage: '정비구역지정', date: '24.08.01' },
      { stage: '추진위승인', date: '24.11.22' },
      { stage: '조합설립', date: '25.03.14' },
      { stage: '사업시행인가', date: '25.11.20' },
    ],
    current_status: { label: '사업시행인가', date: '25.11.20' },
  });

  assert.equal(steps.length, 8, '보조 마커 없이 트랙 노드만 렌더');
  assert.ok(steps.every((s) => !s.aux));
  assert.deepEqual(steps.map((s) => s.dot), [
    'done','done','done','done','done','current','future','future',
  ]);
  assert.equal(steps[5].isCurrent, true);
  assert.equal(steps[5].date, '25.11.20');
  assert.equal(steps[7].last, true);
  // 21.12 → 23.05 = 17개월(2년 미만) → 미표시 / 23.05 → 24.08 = 15개월 → 미표시
  assert.equal(steps[1].gapText, '');
  assert.equal(steps[2].gapText, '');
  assert.equal(progressed, 6);
  assert.equal(summary, '6 / 8단계');
});

/* ── 케이스 2: 트랙 밖 current (상도15 · 시공사선정) ─────────────────── */
test('트랙 밖 current — 마지막 완료 노드 뒤에 다이아몬드 보조 마커', () => {
  const { steps, progressed } = buildTimeline(SINTONG, {
    completed: [
      { stage: '대상지선정', date: '21.12.28' },
      { stage: '기획완료', date: '23.02.09' },
      { stage: '정비구역지정', date: '24.05.16' },
      { stage: '추진위승인', date: '24.09.03' },
      { stage: '조합설립', date: '25.04.25' },
      { stage: '사업시행인가', date: '26.01.30' },
    ],
    current_status: { label: '시공사선정', date: '26.03.14' },
  });

  assert.equal(steps.length, 9, '트랙 8노드 + 보조 마커 1');
  const aux = steps.filter((s) => s.aux);
  assert.equal(aux.length, 1);
  assert.equal(aux[0].label, '시공사선정');
  assert.equal(aux[0].date, '26.03.14');
  assert.equal(aux[0].dot, 'diamond');
  assert.equal(aux[0].isCurrent, true);
  // 마지막 done('사업시행인가', idx 5) 바로 뒤 = steps[6]
  assert.equal(steps[5].label, '사업시행인가');
  assert.equal(steps[5].dot, 'done');
  assert.equal(steps[5].lineDone, true, '보조 마커로 이어지는 선은 완료색');
  assert.equal(steps[6].aux, true);
  assert.equal(steps[7].label, '관리처분');
  assert.equal(steps[7].dot, 'future');
  assert.equal(progressed, 6);
});

/* ── 케이스 3: 트랙 진입 전 current (상도24 · 연번부여) ──────────────── */
test('진입 전 current — 첫 노드 앞에 보조 마커, 모든 트랙 노드는 future', () => {
  const { steps, progressed, summary } = buildTimeline(SINTONG, {
    completed: [],
    current_status: { label: '연번부여', date: '26.05.02' },
  });

  assert.equal(steps.length, 9);
  assert.equal(steps[0].aux, true);
  assert.equal(steps[0].label, '연번부여');
  assert.equal(steps[0].dot, 'diamond');
  assert.equal(steps[0].date, '26.05.02');
  assert.ok(steps.slice(1).every((s) => s.dot === 'future'));
  assert.ok(steps.slice(1).every((s) => !s.isCurrent));
  assert.equal(progressed, 0);
  assert.equal(summary, '0 / 8단계');
});

/* ── 부가: 권리산정기준일 캡션 + 2년 이상 경과 표기 ──────────────────── */
test('권리산정기준일 캡션과 2년 이상 경과 표기', () => {
  const { steps } = buildTimeline(SINTONG, {
    completed: [
      { stage: '대상지선정', date: '21.12.28' },
      { stage: '기획완료', date: '24.01.11' },
    ],
    current_status: { label: '기획완료', date: '24.01.11' },
  }, { rightsBaseDate: '21.12.28' });

  assert.equal(steps[0].caption, '권리산정기준일 21.12.28');
  assert.equal(steps[1].gapText, '2년 1개월 소요');
});

/* ── 페이스: 현재 단계 경과 + 서울 중앙값 ──────────────────────────────── */
const JAEGAEBAL = ['정비구역지정','추진위승인','조합설립인가','사업시행인가','관리처분인가','착공'];
const DUR = {
  '조합설립인가→사업시행인가': { n: 95, median: 43, mean: 66, p25: 23, p75: 100 },
  '사업시행인가→관리처분인가': { n: 84, median: 24, mean: 39, p25: 11, p75: 48 },
  '정비구역지정→추진위승인':   { n: 8,  median: 8,  mean: 73, p25: 4,  p75: 70 },
};
const atStage = (label, date) => ({
  completed: [{ stage: label, date }],
  current_status: { label, date },
});

test('페이스 — current 노드에만 경과와 서울 중앙값이 함께 붙는다', () => {
  const { steps } = buildTimeline(JAEGAEBAL, atStage('조합설립인가', '25.02.10'), {
    today: '26.08.12', durations: DUR,
  });
  assert.equal(steps[2].pace, '1년 6개월째 진행 중 · 서울 중앙값 43개월');
  assert.ok(steps.filter((s) => s.pace).length === 1, 'current 외에는 붙지 않는다');
});

test('페이스 — 통계가 없는 유형(신통·모아 등)은 경과만 말한다', () => {
  const { steps } = buildTimeline(JAEGAEBAL, atStage('조합설립인가', '25.02.10'), {
    today: '26.08.12', durations: null,
  });
  assert.equal(steps[2].pace, '1년 6개월째 진행 중');
});

test('페이스 — 표본이 얇은 전환은 중앙값을 말하지 않는다', () => {
  const { steps } = buildTimeline(JAEGAEBAL, atStage('정비구역지정', '25.02.10'), {
    today: '26.08.12', durations: DUR,   // n=8 < PACE_MIN_SAMPLES(20)
  });
  assert.equal(steps[0].pace, '1년 6개월째 진행 중', '중앙값 8개월은 표본 부족으로 빠진다');
});

test('페이스 — 마지막 노드와 트랙 밖 상태에는 붙지 않는다', () => {
  const last = buildTimeline(JAEGAEBAL, atStage('착공', '25.02.10'), {
    today: '26.08.12', durations: DUR,
  });
  assert.equal(last.steps[5].pace, '1년 6개월째 진행 중', '다음 전환이 없어 중앙값은 없다');

  const off = buildTimeline(JAEGAEBAL, {
    completed: [{ stage: '정비구역지정', date: '20.01.01' }],
    current_status: { label: '시공사선정', date: '25.02.10' },
  }, { today: '26.08.12', durations: DUR });
  assert.ok(off.steps.every((s) => !s.pace), '트랙 밖 상태는 비교할 전환이 없다');
});

/* ── 실제 인가 일자가 채워진 노드 (서울 열린데이터 이력 연동 후 케이스) ──── */
test('실제 일자 있는 노드 — done/current 에 날짜가 그대로 실린다', () => {
  const JAEGAEBAL = ['정비구역지정','추진위승인','조합설립인가','사업시행인가','관리처분인가','착공'];
  const { steps, summary } = buildTimeline(JAEGAEBAL, {
    completed: [
      { stage: '정비구역지정', date: '10.04.15' },
      { stage: '추진위승인', date: '11.09.02' },
      { stage: '조합설립인가', date: '14.05.27' },
      { stage: '사업시행인가', date: '22.11.10' },
      { stage: '관리처분인가', date: '25.09.18' },
    ],
    current_status: { label: '관리처분인가', date: '25.09.18' },
  });

  assert.deepEqual(steps.map((s) => s.date), [
    '10.04.15', '11.09.02', '14.05.27', '22.11.10', '25.09.18', '',
  ]);
  assert.deepEqual(steps.map((s) => s.dot), [
    'done', 'done', 'done', 'done', 'current', 'future',
  ]);
  // 날짜가 있으니 2년 이상 간격이 실제로 계산된다
  assert.equal(steps[2].gapText, '2년 8개월 소요');
  assert.equal(steps[3].gapText, '8년 6개월 소요');
  assert.equal(steps[4].gapText, '2년 10개월 소요');
  assert.equal(steps[4].isCurrent, true);
  assert.equal(summary, '5 / 6단계');
});
