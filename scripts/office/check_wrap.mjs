#!/usr/bin/env node
/* 글자 깨짐 검사 (기획서 13-3) — 1440, 768, 390, 360 폭에서 화면을 띄워 한 글자씩 세로로 깨진 글을 센다.
   사용: 긴 값 픽스처(python -m scripts.office.make_fixture --long)로 서버를 띄운 뒤
     PLAYWRIGHT_DIR=<playwright 폴더> CHROME_PATH=<chrome.exe> node scripts/office/check_wrap.mjs [http://localhost:3101] [캡처 폴더] [건물 id]
   판정: 글 조각이 3줄 이상인데 줄마다 폭이 글자 1.6개보다 좁으면 '세로로 깨짐'. 0곳이어야 통과 */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://localhost:3101';
const OUT = process.argv[3] ?? null;
const BID = process.argv[4] ?? '4';
const require = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), 'x.js'));
const { chromium } = require('playwright');
if (OUT) mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const V = 'lat=37.50000&lng=127.03300&z=17';

/** 화면 안의 모든 글 조각을 보고 세로로 깨진 것을 모은다 */
const scan = () => {
  const bad = [];
  const walker = document.createTreeWalker(document.querySelector('.office-root') ?? document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent.trim();
    if (t.length < 2) continue;
    const el = n.parentElement;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (el.getBoundingClientRect().width <= 2) continue;   // 화면 읽기 전용(.o-sr) 글
    const r = document.createRange();
    r.selectNodeContents(n);
    const rects = [...r.getClientRects()].filter((x) => x.width > 0 && x.height > 0);
    if (rects.length < 3) continue;
    const fs = parseFloat(cs.fontSize);
    if (Math.max(...rects.map((x) => x.width)) < fs * 1.6) bad.push(t.slice(0, 30));
  }
  return bad;
};

const total = [];
async function page(width, height, name, path, act) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 800, isMobile: width < 800 });
  const p = await ctx.newPage();
  await p.goto(BASE + path, { waitUntil: 'networkidle', timeout: 60000 });
  await p.waitForTimeout(2500);
  if (act) await act(p);
  await p.waitForTimeout(600);
  const bad = await p.evaluate(scan);
  total.push(...bad.map((b) => `${width} ${name}: ${b}`));
  console.log(`${bad.length ? '깨짐' : '통과'}  ${width} ${name}${bad.length ? `  ${bad.length}곳: ${bad.slice(0, 5).join(' / ')}` : ''}`);
  if (OUT) await p.screenshot({ path: `${OUT}/w${width}-${name}.png` });
  await ctx.close();
}
const openAll = async (p) => {
  for (let i = 0; i < 12; i++) {
    const b = p.locator('.o-fold[aria-expanded="false"]').first();
    if (!(await b.count())) break;
    await b.scrollIntoViewIfNeeded(); await b.click().catch(() => {}); await p.waitForTimeout(250);
  }
};

for (const w of [1440, 768, 390, 360]) {
  const wide = w >= 1200;
  const h = wide ? 900 : 844;
  await page(w, h, 'list', `/office?${V}`);
  await page(w, h, 'filter', `/office?${V}`, async (p) => { await p.locator('.o-filter-btn, button[aria-label="필터"]').first().click(); });
  await page(w, h, 'pop', `/office?${V}&pop=1`);
  // 유동인구 상권 영역 (C-21): 동 단계 라벨과 상권 선택 카드, 필지 단계 격자 선택 카드
  await page(w, h, 'pop-dong', `/office?lat=37.50100&lng=127.03300&z=${wide ? 15 : 14}&pop=1`, async (p) => {
    await p.locator('.o-trade-label').first().click().catch(() => {}); await p.waitForTimeout(500);
  });
  await page(w, h, 'pop-cell', `/office?${V}&pop=1`, async (p) => {
    const box = await p.locator('.o-map-canvas').boundingBox(); await p.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.42);
  });
  // 상세는 전체를 한 장에 담으려고 화면을 길게 띄운다
  if (wide) {
    await page(w, 6200, 'detail', `/office/b/${BID}`);
  } else {
    await page(w, h, 'detail-peek', `/office/b/${BID}`);
    await page(w, 7000, 'detail-full', `/office/b/${BID}`, async (p) => {
      await p.locator('.o-m-grab').click(); await p.waitForTimeout(800); await openAll(p);
    });
  }
}
await browser.close();
console.log(total.length ? `\n세로로 깨진 글 ${total.length}곳` : '\n세로로 깨진 글 0곳');
process.exit(total.length ? 1 : 0);
