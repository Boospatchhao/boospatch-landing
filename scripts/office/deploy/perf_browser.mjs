/* 화면에 그려지는 시간 재기 — 필지 단계 지도 이동 후 핀 표시, 건물 상세 첫 화면 (읽기만 한다. 화면은 캡처하지 않는다)
   사용: PLAYWRIGHT_DIR, CHROME_PATH 를 주고  node scripts/office/deploy/perf_browser.mjs <주소> <건물 id,쉼표>
   결과 줄: moveDom = 지도를 놓은 뒤 핀이 바뀔 때까지, coldH1 = 건물 주소로 바로 열어 지번이 보일 때까지 (ms).
   coldPrice 와 moveRespMax 6000 은 측정 방식의 한계라 보지 않는다 (progress.md) */
import { createRequire } from 'node:module';
import { join } from 'node:path';
const { chromium } = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), 'x.js'))('playwright');
const [BASE, IDS] = process.argv.slice(2);
const ids = IDS.split(',');
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
// Vercel 로그인 보호가 걸린 미리보기: 대표가 만든 자동화용 우회 값을 환경변수로 받으면, 그 주소에만 한 번 보내 쿠키를 받아 둔다.
// (모든 요청 머리말에 붙이면 지도 같은 바깥 서비스로도 값이 나가므로 그렇게 하지 않는다. 값은 출력하지 않는다)
async function newCtx(opts) {
  const ctx = await browser.newContext(opts);
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (secret) await ctx.request.get(`${BASE}/office`, { headers: { 'x-vercel-protection-bypass': secret, 'x-vercel-set-bypass-cookie': 'true' }, maxRedirects: 0 }).catch(() => {});
  return ctx;
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const out = {};
const SPOTS = [['강남역', 37.4995, 127.0308], ['역삼', 37.5, 127.033], ['여의도', 37.5216, 126.9242], ['종로', 37.5704, 126.9838]];

for (const [w, h] of [[1440, 900], [390, 844]]) {
  const O = (out[w] = { move: [], detailCold: [], detailClick: [] });
  // ── 지도 이동 후 핀 ──
  for (const [name, lat, lng] of SPOTS) {
    const ctx = await newCtx({ viewport: { width: w, height: h }, hasTouch: false, isMobile: false });
    const p = await ctx.newPage();
    const api = [];
    p.on('requestfinished', async (r) => { if (r.url().includes('/api/office/')) { const t = r.timing(); api.push({ u: new URL(r.url()).pathname, ms: Math.round(t.responseEnd), size: (await r.sizes().catch(() => null))?.responseBodySize ?? null, at: Date.now() }); } });
    await p.goto(`${BASE}/office?lat=${lat}&lng=${lng}&z=17`, { waitUntil: 'networkidle', timeout: 60000 });
    await p.waitForTimeout(3500);
    const box = await p.locator('.o-map-canvas').boundingBox();
    const cx = box.x + box.width * 0.5, cy = box.y + box.height * (w < 800 ? 0.3 : 0.5);
    for (let i = 0; i < 5; i++) {
      const dx = (i % 2 ? -1 : 1) * Math.min(260, box.width * 0.35), dy = (i % 3 ? 1 : -1) * 120;
      // 핀 집합이 바뀌는 순간을 화면 안에서 잰다
      await p.evaluate(() => {
        window.__t = null; const root = document.querySelector('.o-map-canvas');
        const key = () => [...root.querySelectorAll('[data-pin],[data-cluster]')].map((e) => e.getAttribute('data-pin') ?? 'c' + e.getAttribute('data-cluster')).join(',');
        window.__k0 = key(); window.__key = key;
        window.__mo?.disconnect();
        window.__mo = new MutationObserver(() => { if (window.__t0 && !window.__t && window.__resp && key() !== window.__k0) window.__t = performance.now(); });
        window.__mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-pin'] });
        window.__t0 = null; window.__resp = false;
      });
      const n0 = api.length;
      await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + dx, cy + dy, { steps: 8 });
      const respP = p.waitForResponse((r) => r.url().includes('/buildings/pins'), { timeout: 6000 }).catch(() => null);
      await p.mouse.up();
      const t0 = Date.now();
      await p.evaluate(() => { window.__t0 = performance.now(); });
      const resp = await respP; const tResp = Date.now() - t0;
      await resp?.finished().catch(() => {});
      const tBody = Date.now() - t0;
      await p.evaluate(() => { window.__resp = true; });
      // 핀이 그려질 때까지 (최대 3초). 같은 핀 집합이면 변화가 없으므로 다음 그리기 프레임을 잰다
      const tDom = await p.evaluate(() => new Promise((res) => {
        const start = performance.now();
        const tick = () => { if (window.__t) return res(Math.round(window.__t - window.__t0)); if (performance.now() - start > 1500) return res(null); requestAnimationFrame(tick); };
        tick();
      }));
      const pinsApi = api.slice(n0).filter((a) => a.u.endsWith('/pins')).pop();
      O.move.push({ spot: name, respMs: tResp, bodyMs: tBody, domMs: tDom, apiMs: pinsApi?.ms ?? null, apiBytes: pinsApi?.size ?? null, pins: await p.locator('.o-map-canvas [data-pin]').count(), clusters: await p.locator('.o-map-canvas [data-cluster]').count(), others: api.slice(n0).map((a) => `${a.u.replace('/api/office', '')}:${a.ms}`) });
      await p.waitForTimeout(1300);
    }
    await ctx.close();
  }
  // ── 건물 상세 첫 화면: 주소로 바로 열기 (캐시 없는 새 창) ──
  for (const id of ids) {
    const ctx = await newCtx({ viewport: { width: w, height: h }, hasTouch: w < 800, isMobile: w < 800 });
    const p = await ctx.newPage();
    const api = [];
    p.on('requestfinished', (r) => { if (r.url().includes('/api/office/')) api.push({ u: new URL(r.url()).pathname.replace('/api/office', ''), ms: Math.round(r.timing().responseEnd) }); });
    const t0 = Date.now();
    await p.goto(`${BASE}/office/b/${id}`, { waitUntil: 'commit', timeout: 60000 });
    const tCommit = Date.now() - t0;
    await p.locator('h1').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    const tH1 = Date.now() - t0;
    // 첫 화면 = 지번 + 금액(추정가 또는 실거래가) 숫자가 보일 때
    await p.locator(w < 800 ? '.o-bottom-sheet .o-2xl, .o-bottom-sheet .o-xl, .o-m-full .o-2xl' : '.o-right .o-2xl, .o-right .o-3xl').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    const tPrice = Date.now() - t0;
    const nav = await p.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; const fcp = performance.getEntriesByName('first-contentful-paint')[0]; return { ttfb: Math.round(n.responseStart), dcl: Math.round(n.domContentLoadedEventEnd), fcp: fcp ? Math.round(fcp.startTime) : null }; });
    await p.waitForTimeout(2500);
    O.detailCold.push({ id, commitMs: tCommit, h1Ms: tH1, priceMs: tPrice, ...nav, api: api.map((a) => `${a.u}:${a.ms}`) });
    await ctx.close();
  }
  // ── 건물 상세 첫 화면: 목록에서 눌러 열기 ──
  {
    const ctx = await newCtx({ viewport: { width: w, height: h }, hasTouch: false, isMobile: false });
    const p = await ctx.newPage();
    await p.goto(`${BASE}/office?lat=37.5&lng=127.033&z=17`, { waitUntil: 'networkidle', timeout: 60000 });
    await p.waitForTimeout(3000);
    for (let i = 0; i < 7; i++) {
      if (w < 800) break;   // 모바일은 목록이 시트 안이라 주소 열기 값으로 본다
      const row = p.locator('.o-brow-main').nth(i);
      if (!(await row.count())) break;
      const before = await p.locator('.o-right h1').first().innerText().catch(() => '');
      const respP = p.waitForResponse((r) => /\/api\/office\/buildings\/\d+$/.test(new URL(r.url()).pathname), { timeout: 6000 }).catch(() => null);
      const t0 = Date.now();
      await row.click();
      const resp = await respP; const tApi = Date.now() - t0;
      await p.waitForFunction((b) => { const h = document.querySelector('.o-right h1'); return h && h.textContent && h.textContent !== b; }, before, { timeout: 8000 }).catch(() => {});
      const tH1 = Date.now() - t0;
      O.detailClick.push({ i, apiMs: tApi, h1Ms: tH1, status: resp?.status() ?? null });
      await p.waitForTimeout(1500);
    }
    await ctx.close();
  }
  const mv = O.move.filter((m) => m.domMs != null || m.bodyMs != null);
  O.summary = {
    moveRespMedian: med(O.move.map((m) => m.bodyMs)), moveRespMax: Math.max(...O.move.map((m) => m.bodyMs)),
    moveDomMedian: med(O.move.filter((m) => m.domMs != null).map((m) => m.domMs)), moveDomMax: Math.max(...O.move.filter((m) => m.domMs != null).map((m) => m.domMs), 0), moveDomNull: O.move.filter((m) => m.domMs == null).length,
    pinsApiMedian: med(O.move.filter((m) => m.apiMs != null).map((m) => m.apiMs)),
    coldH1Median: med(O.detailCold.map((d) => d.h1Ms)), coldPriceMedian: med(O.detailCold.map((d) => d.priceMs)), coldPriceMax: Math.max(...O.detailCold.map((d) => d.priceMs)), coldFcpMedian: med(O.detailCold.map((d) => d.fcp ?? 0)),
    clickH1Median: med(O.detailClick.map((d) => d.h1Ms)), clickH1Max: Math.max(...O.detailClick.map((d) => d.h1Ms), 0), n: mv.length,
  };
  console.log(w, JSON.stringify(O.summary));
}
await browser.close();
