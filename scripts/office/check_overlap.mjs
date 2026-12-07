#!/usr/bin/env node
/* 핀 겹침과 검정 배경 검사 (기획서 13-4, 13-7) — 강남역, 논현역, 역삼역 일대를 16·17·18 단계로 띄워 센다.
   사용: PLAYWRIGHT_DIR=<playwright 폴더> CHROME_PATH=<chrome.exe> node scripts/office/check_overlap.mjs [http://localhost:3100] [캡처 폴더]
   · 겹친 핀: 기본 핀, 작은 핀, 묶음 핀끼리, 그리고 이름이 보이는 지하철역·금융 칩과 건물 핀이 겹친 쌍. 0개여야 통과
     (건물 핀에 져서 아이콘 원으로 줄어든 금융 칩·역은 핀 아래에 있어도 된다)
   · 검정 배경: 지도 위 표시 중 배경이 거의 검은 것. 선택한 건물 핀 하나만 있어야 통과 */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:3100';
const OUT = process.argv[3] ?? null;
const require = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), 'x.js'));
const { chromium } = require('playwright');
if (OUT) mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

const PLACES = { 강남역: [37.4979, 127.0276], 논현역: [37.5110, 127.0216], 역삼역: [37.5006, 127.0364] };
const probe = () => {
  const box = document.querySelector('.o-map-canvas').getBoundingClientRect();
  const vis = (e) => {
    const r = e.getBoundingClientRect();
    if (!r.width || r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom) return null;
    const btn = e.closest('[data-pin],[data-cluster],[data-branch]') ?? e;
    if (getComputedStyle(btn).visibility === 'hidden' || btn.closest('[style*="display: none"]')) return null;
    return r;
  };
  const items = [];
  for (const e of document.querySelectorAll('.o-map-canvas .o-pin, .o-map-canvas .o-pin-s, .o-map-canvas .o-cluster')) { const r = vis(e); if (r) items.push({ k: 'pin', t: e.textContent.trim(), r }); }
  for (const e of document.querySelectorAll('.o-map-canvas .o-fin-pin:not(.small), .o-map-canvas .o-station:not(.icon)')) { const r = vis(e); if (r) items.push({ k: 'other', t: e.textContent.trim(), r }); }
  const ov = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
  const pairs = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    if (items[i].k === 'other' && items[j].k === 'other') continue;
    if (ov(items[i].r, items[j].r)) pairs.push(`${items[i].t} / ${items[j].t}`);
  }
  // 검정 배경
  const dark = [];
  for (const e of document.querySelectorAll('.o-map-canvas *')) {
    const c = getComputedStyle(e).backgroundColor;
    const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(c);
    if (!m || (m[4] != null && Number(m[4]) < 0.5)) continue;
    if (Number(m[1]) + Number(m[2]) + Number(m[3]) > 120) continue;
    if (!vis(e)) continue;
    const pin = e.closest('.o-pin');
    if (pin && pin.classList.contains('sel')) continue;
    dark.push(e.className || e.tagName);
  }
  return { n: items.filter((x) => x.k === 'pin').length, pairs, dark };
};

let bad = 0;
for (const [name, [lat, lng]] of Object.entries(PLACES)) {
  for (const z of [16, 17, 18]) {
    for (const extra of ['', '&fin=1']) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const p = await ctx.newPage();
      await p.goto(`${BASE}/office?lat=${lat}&lng=${lng}&z=${z}${extra}`, { waitUntil: 'networkidle', timeout: 60000 });
      await p.waitForTimeout(3500);
      const r = await p.evaluate(probe);
      bad += r.pairs.length + r.dark.length;
      console.log(`${r.pairs.length || r.dark.length ? '실패' : '통과'}  ${name} z${z}${extra ? ' 금융' : ''}  표시 ${r.n}개 · 겹친 쌍 ${r.pairs.length} · 검정 배경 ${r.dark.length}`
        + (r.pairs.length ? `  [${r.pairs.slice(0, 4).join(' | ')}]` : '') + (r.dark.length ? `  {${r.dark.slice(0, 3).join(', ')}}` : ''));
      if (OUT && z === 17) await p.screenshot({ path: `${OUT}/${name}-z${z}${extra ? '-fin' : ''}.png` });
      await ctx.close();
    }
  }
}
// 건물을 고른 화면: 검정은 그 핀 하나만
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/office/b/${process.env.SEL_ID ?? '177'}?fin=1`, { waitUntil: 'networkidle', timeout: 60000 });
  await p.waitForTimeout(4000);
  const r = await p.evaluate(probe);
  const sel = await p.evaluate(() => document.querySelectorAll('.o-map-canvas .o-pin.sel').length);
  bad += r.pairs.length + r.dark.length + (sel === 1 ? 0 : 1);
  console.log(`${r.pairs.length || r.dark.length || sel !== 1 ? '실패' : '통과'}  건물 선택  선택 핀 ${sel}개 · 겹친 쌍 ${r.pairs.length} · 그 밖의 검정 배경 ${r.dark.length}`);
  if (OUT) await p.screenshot({ path: `${OUT}/selected.png` });
  await ctx.close();
}
await browser.close();
console.log(bad ? `\n문제 ${bad}건` : '\n겹친 핀 0개, 검정 배경은 선택한 핀에만');
process.exit(bad ? 1 : 0);
