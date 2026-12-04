#!/usr/bin/env node
/* 오피스/건물 화면 문구 검사 (기획서 3-6). 금지어가 화면에 나가는 문자열에 있으면 실패한다.
   · 대상: app/office, app/api/office 의 문자열 리터럴과 JSX 텍스트 (주석은 보지 않는다)
   · labels.ui.ts 는 느낌표, 이모지, 긴 줄표도 본다
   사용: node scripts/office/check_copy.mjs */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const ROOTS = ['app/office', 'app/api/office'];
const FORBIDDEN = ['AI', '인공지능', '스마트', '인사이트', '솔루션', '최적', '한눈에', '쉽고 빠르게', '놓치지 마세요', '저평가', '급매', '손절',
  '매수 고려', '투자 추천', '수익 보장', '확정 수익', '적정가', '예측가'];
const hasForbidden = (s) => FORBIDDEN.filter((w) => (w === 'AI' ? /(^|[^A-Za-z])AI([^A-Za-z]|$)/.test(s) : s.includes(w)));
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function walk(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/[.](ts|tsx)$/.test(e) && !/[.]test[.]/.test(e)) out.push(p);
  }
  return out;
}
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;
const LINE_COMMENT = /(^|[^:'"`])\/\/.*$/;
const stripComments = (src) => src.replace(BLOCK_COMMENT, '').split('\n').map((l) => l.replace(LINE_COMMENT, '$1')).join('\n');
const LITERAL = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;
const JSX_TEXT = />([^<>{}]*[가-힣][^<>{}]*)</g;
function strings(src) {
  const out = [];
  for (const m of src.matchAll(LITERAL)) out.push(m[1] ?? m[2] ?? m[3] ?? '');
  for (const m of src.matchAll(JSX_TEXT)) out.push(m[1]);
  return out;
}

const bad = [];
for (const root of ROOTS) {
  for (const f of walk(join(ROOT, root))) {
    const rel = relative(ROOT, f).split(sep).join('/');
    const isLabels = rel.endsWith('labels.ui.ts');
    for (const s of strings(stripComments(readFileSync(f, 'utf-8')))) {
      if (!/[가-힣]/.test(s)) continue;
      for (const w of hasForbidden(s)) bad.push(`${rel}: 금지어 '${w}' → ${s.slice(0, 50)}`);
      if (isLabels) {
        if (s.includes('!')) bad.push(`${rel}: 느낌표 → ${s.slice(0, 50)}`);
        if (s.includes('—') || s.includes('–')) bad.push(`${rel}: 긴 줄표 → ${s.slice(0, 50)}`);
        if (EMOJI.test(s)) bad.push(`${rel}: 이모지 → ${s.slice(0, 50)}`);
      }
    }
  }
}
if (bad.length) {
  console.error(`문구 검사 실패 ${bad.length}건`);
  for (const b of bad) console.error('  ' + b);
  process.exit(1);
}
console.log('문구 검사 통과: 금지어 0건');
