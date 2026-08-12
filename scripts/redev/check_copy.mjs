/* 금지어·고지문 검사 — npm run check:redev
   1) UI 카피에 '추천'·'보장' 이 없어야 한다
   2) 추정 금액에 '확정' 을 쓰지 않는다 (허용 목록 외)
   3) 고지문은 COPY 상수 밖에서 하드코딩되지 않는다 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['app/redev', 'app/api/redev'];
const ALLOW = [
  '공급계획 미확정', '확정구역 대비 갭', '주변 확정구역',
  '실사 확정 스펙', '진행단계로 모드만 확정',
  "'확정' 표현을 쓰지 않는", '확정·보장 표현을 쓰지 않는',
];
const DISCLAIMERS = [
  '공공데이터 기반 추정치이며', '네이버부동산이며', '실거래가 없습니다',
  '수집된 매물이 없습니다', '정비구역에 속하지 않는', '건축물대장에서 확인되지',
];

const files = [];
const walk = (d) => {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(p) && !p.includes('_mock')) files.push(p);
  }
};
ROOTS.forEach(walk);

let bad = 0;
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  src.split('\n').forEach((line, i) => {
    const at = `${f}:${i + 1}`;
    for (const w of ['추천', '보장']) {
      if (line.includes(w) && !ALLOW.some((a) => line.includes(a))) {
        console.log(`✗ 금지어 '${w}' — ${at}`); bad++;
      }
    }
    if (line.includes('확정') && !ALLOW.some((a) => line.includes(a))) {
      console.log(`✗ 추정 문맥의 '확정' — ${at}: ${line.trim().slice(0, 90)}`); bad++;
    }
    if (!f.endsWith('constants.ts')) {
      for (const d of DISCLAIMERS) {
        if (line.includes(d)) { console.log(`✗ 고지문 하드코딩 — ${at}`); bad++; }
      }
    }
  });
}
console.log(bad === 0 ? `✓ 검사 통과 (${files.length}개 파일)` : `✗ ${bad}건 발견`);
process.exit(bad === 0 ? 0 : 1);
