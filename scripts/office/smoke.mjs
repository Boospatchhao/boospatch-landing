#!/usr/bin/env node
/* 오피스/건물 여정 점검 — 실제 브라우저로 주요 흐름을 따라가 본다.
   사용: 서버를 띄운 뒤  node scripts/office/smoke.mjs [http://localhost:3100]
   playwright 는 저장소 의존성이 아니다. PLAYWRIGHT_DIR(playwright 가 깔린 폴더)와
   CHROME_PATH(크롬 실행 파일)를 환경변수로 준다. */
import { createRequire } from 'node:module';
import { join } from 'node:path';

// SMOKE_SLOW=1 이면 0.5초 넘게 걸린 API 요청을 적는다 (줄 선 시간 wait, 서버 응답까지 ttfb). 실패 원인을 가릴 때 쓴다
const slowLog = [];
function watchSlow(pg) {
  if (!process.env.SMOKE_SLOW) return;
  const t = new Map();
  pg.on('request', (r) => { if (r.url().includes('/api/')) t.set(r, Date.now()); });
  pg.on('requestfinished', (r) => {
    const st = t.get(r); if (!st) return;
    const ms = Date.now() - st, tm = r.timing();
    if (ms > 500) slowLog.push(`${ms}ms (줄 선 시간 ${Math.round(tm.requestStart)}ms, 서버 ${Math.round(tm.responseStart - tm.requestStart)}ms) ${new URL(r.url()).pathname}${new URL(r.url()).search.slice(0, 40)}`);
  });
  pg.on('requestfailed', (r) => { if (r.url().includes('/api/') && !/aborted|ABORTED/.test(r.failure()?.errorText ?? '')) slowLog.push(`실패 ${r.failure()?.errorText} ${new URL(r.url()).pathname}`); });
}
process.on('exit', () => { if (process.env.SMOKE_SLOW && slowLog.length) console.log(['느린 요청:', ...slowLog].join(String.fromCharCode(10) + '  ')); });

const BASE = process.argv[2] ?? 'http://localhost:3100';
const require = createRequire(join(process.env.PLAYWRIGHT_DIR ?? process.cwd(), 'x.js'));
const { chromium } = require('playwright');

const results = [];
const check = (name, ok, note = '') => { results.push({ name, ok }); console.log(`${ok ? '통과' : '실패'}  ${name}${note ? `  (${note})` : ''}`); };
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

async function open(width, height, path) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 800, isMobile: width < 800 });
  const page = await ctx.newPage();
  watchSlow(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  page.on('response', (r) => { if (r.url().includes('/api/office') && r.status() >= 500) errors.push(`${r.status()} ${r.url().slice(0, 120)}`); });
  await page.goto(BASE + path, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(2500);
  return { page, ctx, errors };
}
const path = (page) => new URL(page.url()).pathname;
const query = (page) => new URL(page.url()).searchParams;

// ── 데스크톱 1440 ──
{
  const { page, ctx, errors } = await open(1440, 900, '/office');
  check('필지 단계: 핀이 보인다', (await page.locator('[data-pin]').count()) > 0);
  const band = await page.locator('[data-pin] .o-pin .band').first().innerText();
  check('핀: 위 띠는 종류 약어 · 거래연월', /^(근생|업무|상주|토지) · \d{2}\.\d{2}$/.test(band), band);
  const pinLabel = await page.locator('[data-pin] .o-pin').first().locator('..').getAttribute('aria-label');
  check('핀: 읽어 주는 이름은 지번, 종류, 거래연월, 금액', /^.+동 .+, (근린생활|업무시설|상가주택|토지), \d{2}년 \d{1,2}월 거래, .+(억|만|조)$/.test(pinLabel ?? ''), pinLabel ?? '');
  const tip = await page.evaluate(() => {   // 꼬리 끝이 건물 중심 좌표 (마커 기준점) 에 오는지
    const b = document.querySelector('[data-pin]:not(.dot)'); const host = b?.parentElement;
    if (!b || !host) return null;
    const r = b.getBoundingClientRect(), h = host.getBoundingClientRect();
    return { dx: Math.round(r.left + r.width / 2 - h.left), dy: Math.round(r.bottom - h.top) };
  });
  check('핀: 꼬리 끝이 기준점', !!tip && Math.abs(tip.dx) <= 1 && Math.abs(tip.dy) <= 1, JSON.stringify(tip));
  check('필지 단계: 범례가 보인다', await page.locator('.o-legend').isVisible());
  check('주소에 지도 위치가 담긴다', query(page).has('lat') && query(page).has('z'));
  check('목록 행이 있다', (await page.locator('.o-brow').count()) > 0);

  const t0 = Date.now();
  await page.locator('.o-zoom button').first().click();
  await page.waitForResponse((r) => r.url().includes('/buildings/pins'), { timeout: 5000 }).catch(() => {});
  check('지도 이동 뒤 1초 안에 핀 응답', Date.now() - t0 < 1400, `${Date.now() - t0}ms (이동 멈춤 대기 300ms 포함)`);
  await page.locator('.o-zoom button').last().click();
  await page.waitForTimeout(1200);

  await page.locator('.o-brow-main').first().click();
  await page.waitForTimeout(2000);
  check('목록 행을 누르면 건물 고유 주소로 간다', /^\/office\/b\/\d+$/.test(path(page)));
  check('상세가 열린다', await page.locator('.o-right h1').isVisible());
  check('선택한 핀이 검은색 하나', (await page.locator('.o-map-canvas .o-pin.sel').count()) === 1);
  check('선택한 핀이 맨 위', await page.evaluate(() => {
    const sel = document.querySelector('.o-pin.sel')?.closest('[data-pin]')?.parentElement;
    const z = (e) => Number(getComputedStyle(e).zIndex) || 0;
    return !!sel && [...document.querySelectorAll('[data-pin]')].every((b) => b.parentElement === sel || z(b.parentElement) < z(sel));
  }));
  check('추정가 고지가 보인다', (await page.locator('.o-right').innerText()).includes('감정평가액이 아니에요'));
  const body = await page.locator('.o-right').innerText();
  check('상세 블록 순서: 임대료 → 수익률 계산 → 매매 → 건물 정보',
    body.indexOf('임대료') < body.indexOf('수익률 계산') && body.indexOf('수익률 계산') < body.indexOf('매매') && body.indexOf('매매') < body.lastIndexOf('정보'));

  // 수익률: 값을 바꾸면 결과가 바로 바뀌고 '직접 입력' 배지가 붙는다
  const rent = page.locator('.o-right .o-field input').nth(1);
  await rent.fill('3000');
  await page.waitForTimeout(200);
  const y = await page.locator('.o-right section').nth(2).innerText();
  check('수익률: 월 임대 수입을 넣으면 결과가 나온다', /\d\.\d%/.test(y) && y.includes('직접 입력'));
  await page.locator('.o-right .o-field input').nth(3).fill('80');
  await page.locator('.o-right .o-field input').nth(4).fill('9');
  await page.locator('.o-right .o-field input').nth(1).fill('100');
  await page.waitForTimeout(200);
  check('수익률: 이자가 더 크면 문구가 나온다', (await page.locator('.o-right').innerText()).includes('이자가 임대 수입보다 커요'));
  await page.locator('.o-right >> text=처음 값으로').click();
  check('수익률: 처음 값으로', !(await page.locator('.o-right section').nth(2).innerText()).includes('직접 입력'));

  // 주변 상권 (기획서 12장): 상세와 따로 불러 뒤에 채워진다
  await page.waitForSelector('.o-conc', { timeout: 8000 }).catch(() => {});
  const area = await page.locator('.o-right section[aria-label="주변 상권"]').innerText().catch(() => '');
  check('주변 상권: 입지 유형과 조건 표가 나온다', area.includes('입지 유형') && (await page.locator('.o-conds li').count()) === 5);
  check('주변 상권: 고지 한 줄이 항상 붙는다', area.includes('공공 통계로 계산한 참고 내용이에요. 실제 입지는 현장에서 확인해 주세요'));
  check('주변 상권: 영역 순서 상권 구조 → 유동인구 → 지하철 → 주변 금융 지점',
    area.indexOf('상권 구조') < area.indexOf('유동인구') && area.indexOf('유동인구') < area.indexOf('지하철') && area.indexOf('지하철') < area.indexOf('주변 금융 지점'));
  check('주변 상권: 영역마다 출처가 있다', (area.match(/출처:/g) ?? []).length >= 4);
  check('주변 상권: 점수·등급 표현이 없다', !/점수|등급|[0-9]+점/.test(area));
  const whole = await page.locator('.o-right').innerText();
  check('주변 상권: 수익률 계산 다음, 매매 앞', whole.indexOf('수익률 계산') < whole.indexOf('주변 상권') && whole.indexOf('주변 상권') < whole.indexOf('실거래 신고 기준'));

  await page.goBack();
  await page.waitForTimeout(800);
  check('뒤로 가기를 누르면 상세가 닫힌다', path(page) === '/office' && (await page.locator('.o-right').count()) === 0);
  check('뒤로 간 뒤에도 지도가 그대로다 (핀 유지)', (await page.locator('[data-pin]').count()) > 0);

  // 필터
  await page.locator('.o-filter-btn').click();
  await page.locator('.o-filter .o-chip', { hasText: '업무' }).click();
  await page.waitForTimeout(900);
  const label = await page.locator('.o-filter-foot .o-btn').innerText();
  check('필터: 버튼 숫자가 바로 바뀐다', /건물 [\d,]+개 보기/.test(label), label);
  check('필터: 주소에 담긴다', query(page).get('kind') === 'office');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  check('필터: 새로고침 뒤에도 유지되고 배지에 조건 수가 나온다', query(page).get('kind') === 'office' && (await page.locator('.o-filter-btn .o-count').innerText()) === '1');
  await page.locator('.o-filter-btn').click();
  await page.locator('.o-filter-foot >> text=초기화').click();
  await page.waitForTimeout(500);
  check('필터: 초기화하면 주소가 깨끗하다', !query(page).has('kind'));
  await page.locator('.o-filter [aria-label=닫기]').click();

  // 레이어 칩, 총액/단가
  await page.locator('.o-left .o-chip', { hasText: '실거래' }).click();
  await page.waitForTimeout(700);
  check('실거래를 끄면 핀이 사라진다', (await page.locator('[data-pin]').count()) === 0 && query(page).get('tx') === '0');
  await page.locator('.o-left .o-chip', { hasText: '실거래' }).click();
  await page.waitForTimeout(1200);
  const before = await page.locator('[data-pin] .o-pin .amt').first().innerText();
  await page.locator('.o-seg button', { hasText: '단가' }).click();
  await page.waitForTimeout(500);
  const after = await page.locator('[data-pin] .o-pin .amt').first().innerText();
  check('단가를 고르면 핀 금액이 대지 평당가로 바뀐다', before !== after, `${before} → ${after}`);

  // 금융 지점 레이어: 기본 꺼짐, 주소에 담긴다
  check('금융 지점 레이어는 기본이 꺼짐', (await page.locator('.o-left .o-chip', { hasText: '금융 지점' }).getAttribute('aria-pressed')) === 'false');
  await page.locator('.o-left .o-chip', { hasText: '금융 지점' }).click();
  await page.waitForTimeout(1200);
  check('금융 지점 레이어를 켜면 주소에 담긴다', query(page).get('fin') === '1');
  check('금융 지점 레이어: 범례가 은행·증권사·저축은행·상호금융(켜고 끄기)·지하철역으로 (13-5)', (await page.locator('.o-legend').innerText()).replace(/\s+/g, '') === '은행증권사저축은행상호금융지하철역');
  await page.locator('.o-left .o-chip', { hasText: '금융 지점' }).click();
  await page.waitForTimeout(400);

  // 키보드: 검색 → 결과 선택
  await page.locator('.o-search input').fill('강남역');
  await page.waitForTimeout(2500);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2000);
  check('검색: 키보드로 결과를 골라 지도가 이동한다', Math.abs(Number(query(page).get('lat')) - 37.498) < 0.01);

  // 구 단계 → 동 단계 → 서울 밖
  await page.goto(`${BASE}/office?lat=37.5665&lng=126.978&z=11`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);
  check('구 단계: 말풍선 25개', (await page.locator('.o-bubble.gu').count()) === 25);
  await page.locator('.o-bubble.gu', { hasText: '강남구' }).click();
  await page.waitForTimeout(3000);
  check('구 말풍선을 누르면 동 단계로 간다', (await page.locator('.o-bubble.dong').count()) > 0 && (await page.locator('.o-legend').count()) === 0);
  await page.goto(`${BASE}/office?lat=35.16&lng=129.06&z=15`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  check('서울 밖: 배너가 나오고 핀이 없다', (await page.locator('.o-banner').innerText()).includes('지금은 서울만 볼 수 있어요') && (await page.locator('[data-pin]').count()) === 0);
  await page.locator('.o-banner >> text=서울로 돌아가기').click();
  await page.waitForTimeout(3500);
  check('서울로 돌아가기', (await page.locator('.o-banner').count()) === 0 && (await page.locator('[data-pin]').count()) > 0);
  check('데스크톱: 화면 오류 없음', errors.length === 0, errors.slice(0, 2).join(' | '));
  await ctx.close();
}

// ── 모바일 390 ──
{
  const { page, ctx, errors } = await open(390, 844, '/office');
  const sheetH = async () => Math.round((await page.locator('.o-m-sheet').boundingBox()).height);
  check('모바일: 시트가 반 높이로 열린다', Math.abs((await sheetH()) - 422) < 6, `${await sheetH()}px`);
  await page.locator('.o-m-grab').click();
  await page.waitForTimeout(500);
  check('모바일: 시트 전체', (await sheetH()) > 700);
  await page.locator('.o-m-grab').click();
  await page.waitForTimeout(500);
  // 접힘 높이는 지역 요약 상자에 맞춘다 (2026-12-08): 요약이 다 보이고, 화면의 1/3 을 넘지 않는다
  const sum = await page.evaluate(() => { const t = document.querySelector('.o-m-sheet .o-area-summary')?.getBoundingClientRect(); return t ? { bottom: t.bottom, vh: innerHeight } : null; });
  check('모바일: 시트 접힘에서 지역 요약이 다 보임', !!sum && sum.bottom <= sum.vh && (await sheetH()) < sum.vh / 3);
  check('모바일: 핀도 2단 말풍선 (종류 약어 · 거래연월 / 금액)', /^(근생|업무|상주|토지) · \d{2}\.\d{2}$/.test(await page.locator('[data-pin] .o-pin .band').first().innerText()));

  const small = await page.evaluate(() => [...document.querySelectorAll('.office-root button')].filter((b) => {
    const r = b.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44) && !b.closest('.o-seg') && !b.classList.contains('o-m-grab');
  }).map((b) => `${b.className || b.getAttribute('aria-label')}:${Math.round(b.getBoundingClientRect().width)}x${Math.round(b.getBoundingClientRect().height)}`).slice(0, 5));
  check('모바일: 터치 영역 44 이상', small.length === 0, small.join(', '));

  // 묶음에 들어가 숨은 핀이 DOM 맨 앞에 올 수 있다. 보이는 핀을 누른다
  await page.locator('[data-pin]').locator('visible=true').first().click({ force: true });
  await page.waitForTimeout(2500);
  check('모바일: 핀을 누르면 건물 시트가 반 높이로', /^\/office\/b\/\d+$/.test(path(page)) && Math.abs((await sheetH()) - 344) < 6);
  await page.locator('.o-m-grab').click();
  await page.waitForTimeout(800);
  check('모바일: 시트를 올리면 전체 화면 상세', await page.locator('.o-m-full').isVisible());
  const overflow = await page.evaluate(() => [...document.querySelectorAll('.o-m-full table')].some((t) => t.scrollWidth > t.parentElement.clientWidth + 1));
  check('모바일: 표에 가로 스크롤 없음', !overflow);
  await page.waitForSelector('.o-m-full .o-conc', { timeout: 8000 }).catch(() => {});
  const folds = page.locator('.o-m-full .o-fold');
  check('모바일: 주변 상권의 영역 4개가 접혀 있다', (await folds.count()) === 4 && (await folds.first().getAttribute('aria-expanded')) === 'false');
  await folds.nth(2).click();
  await page.waitForTimeout(300);
  check('모바일: 누르면 펼쳐진다', (await folds.nth(2).getAttribute('aria-expanded')) === 'true');
  const order = await page.locator('.o-m-full section').nth(2).innerText();
  check('모바일: 수익률 결과가 입력 위', order.indexOf('표면 수익률') < order.indexOf('매입가'));
  await page.locator('.o-m-bar [aria-label=뒤로]').click();
  await page.locator('.o-m-sheet [aria-label=닫기]').click();
  await page.waitForTimeout(600);
  check('모바일: 닫으면 목록으로', path(page) === '/office');
  await page.locator('.o-m-top [aria-label=필터]').click();
  await page.waitForTimeout(400);
  const fb = await page.locator('.o-filter').boundingBox();
  check('모바일: 필터는 전체 화면', fb.width === 390 && fb.height === 844);
  check('모바일: 화면 오류 없음', errors.length === 0, errors.slice(0, 2).join(' | '));
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length}항목 중 ${results.length - failed.length} 통과`);
process.exit(failed.length ? 1 : 0);
