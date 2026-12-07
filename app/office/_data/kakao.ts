/* ==========================================================================
   카카오 로컬 API (server-only) — 주변 금융 지점 (기획서 12-6)
   · 호출은 반드시 서버에서. REST 키(KAKAO_REST_API_KEY)를 브라우저로 내려보내지 않는다
   · 응답은 DB 에 저장하지 않는다. 같은 좌표(50m 단위)와 반경은 메모리에 10분만 둔다 (12-12 3번 기본값)
   · 키가 없거나 호출이 실패하면 available:false — 화면은 '자료 없음', 조건 5번은 분모에서 빠진다
   ========================================================================== */
import { FINANCE } from '../_lib/constants.ts';
import { quadrantRects, roundCoord, summarizeBranches, type KakaoPlace } from '../_lib/finance.ts';
import type { FinanceResponse } from '../_lib/types.ts';

const BASE = 'https://dapi.kakao.com/v2/local/search';
const TIMEOUT_MS = 3500;
const cache = new Map<string, { at: number; value: FinanceResponse }>();

interface Page { documents: KakaoPlace[]; meta: { is_end: boolean; pageable_count: number; total_count: number } }

async function page(path: string, params: Record<string, string>, key: string): Promise<Page> {
  const u = new URL(`${BASE}/${path}`);
  u.search = new URLSearchParams(params).toString();
  const r = await fetch(u, { headers: { Authorization: `KakaoAK ${key}` }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
  if (!r.ok) throw new Error(`kakao ${r.status}`);
  return r.json() as Promise<Page>;
}

/** 한 검색을 끝 쪽까지 (15건씩 최대 3쪽 = 45건). capped: 결과가 45건에서 잘렸는지 */
async function all(path: string, params: Record<string, string>, key: string): Promise<{ docs: KakaoPlace[]; capped: boolean }> {
  const docs: KakaoPlace[] = [];
  for (let p = 1; p <= FINANCE.maxPages; p++) {
    const res = await page(path, { ...params, size: String(FINANCE.pageSize), page: String(p) }, key);
    docs.push(...res.documents);
    if (res.meta.is_end) return { docs, capped: false };
    if (p === FINANCE.maxPages) return { docs, capped: res.meta.total_count > FINANCE.pageSize * FINANCE.maxPages };
  }
  return { docs, capped: false };
}

const unavailable = (radiusM: number): FinanceResponse => ({
  available: false, radiusM, fetchedAt: null, securities: 0, banks: 0, nearestSecuritiesM: null, nearestBankM: null, brands: [], branches: [],
});

export async function financeBranches(lat: number, lng: number, radiusM: number = FINANCE.radiusM): Promise<FinanceResponse> {
  const key = process.env.KAKAO_REST_API_KEY;
  const c = roundCoord(lat, lng, FINANCE.roundM);
  if (!key) return process.env.OFFICE_FINANCE_FIXTURE === '1' ? fixture(c, radiusM) : unavailable(radiusM);
  const ck = `${c.lat.toFixed(5)},${c.lng.toFixed(5)},${radiusM}`;
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < FINANCE.cacheMs) return hit.value;

  const around = { x: String(c.lng), y: String(c.lat), radius: String(radiusM), sort: 'distance' };
  try {
    const keyword = (q: string) => all('keyword.json', { ...around, query: q }, key).then((r) => r.docs);
    const [bank, securities, pb, wm] = await Promise.all([
      all('category.json', { ...around, category_group_code: 'BK9' }, key),
      keyword('증권'), keyword('PB센터'), keyword('WM센터'),
    ]);
    let banks = bank.docs;
    if (bank.capped) {
      // 은행이 45건을 넘는 지역: 네 구역으로 나눠 다시 찾는다
      const parts = await Promise.all(quadrantRects(c.lat, c.lng, radiusM).map((rect) =>
        all('category.json', { category_group_code: 'BK9', rect }, key).then((r) => r.docs)));
      banks = parts.flat();
    }
    const s = summarizeBranches({ banks, securities, wealth: [...pb, ...wm] }, c, radiusM);
    const value: FinanceResponse = { available: true, radiusM, fetchedAt: new Date().toISOString(), ...s };
    cache.set(ck, { at: Date.now(), value });
    if (cache.size > 500) cache.delete(cache.keys().next().value as string);
    return value;
  } catch {
    return unavailable(radiusM);
  }
}

/* 화면 상태 확인용 가짜 지점 — 실제 서비스 데이터가 아니다.
   카카오 키가 없을 때 OFFICE_FINANCE_FIXTURE=1 로만 켠다 (기획서 12-10: 키를 못 찾으면 가짜 데이터로 진행).
   실제 응답과 같은 모양으로 만들어 같은 정리 과정(ATM 제외, 중복 제거, 브랜드)을 그대로 탄다 */
function fixture(c: { lat: number; lng: number }, radiusM: number): FinanceResponse {
  const BANK = '금융,보험 > 금융서비스 > 은행';
  const SEC = '금융,보험 > 금융서비스 > 증권사';
  const at = (id: string, name: string, cat: string, dx: number, dy: number): KakaoPlace => ({
    id: `fx-${id}`, place_name: name, category_name: cat, road_address_name: '[가짜 주소]', place_url: '',
    x: String(c.lng + dx / (111_000 * Math.cos((c.lat * Math.PI) / 180))), y: String(c.lat + dy / 111_000),
  });
  const banks = [
    at('b1', '신한은행 [가짜]금융센터', `${BANK} > 신한은행`, 110, 100), at('b2', 'KB국민은행 [가짜]지점', `${BANK} > KB국민은행`, -150, 120),
    at('b3', '우리은행 [가짜]지점', `${BANK} > 우리은행`, 240, -150), at('b4', '하나은행 [가짜]지점', `${BANK} > 하나은행`, -260, -180),
    at('b5', '신한은행 [가짜]2지점', `${BANK} > 신한은행`, 330, 210), at('b6', 'NH농협은행 [가짜]지점', `${BANK} > NH농협은행`, -60, -390),
    at('b7', '우리은행 ATM [가짜]', `${BANK} > 우리은행`, 30, 40), at('b8', 'IBK기업은행 [가짜]지점', `${BANK} > IBK기업은행`, 420, -120),
  ];
  const securities = [
    at('s1', '삼성증권 [가짜]금융센터', `${SEC} > 삼성증권`, 90, -80), at('s2', '미래에셋증권 [가짜]WM', `${SEC} > 미래에셋증권`, -210, 150),
    at('s3', 'KB증권 [가짜]지점', `${SEC} > KB증권`, 300, 330), at('x1', '증권가 [가짜]식당', '음식점 > 한식', 50, 50),
  ];
  const s = summarizeBranches({ banks, securities, wealth: [securities[1]] }, c, radiusM);
  return { available: true, radiusM, fetchedAt: new Date().toISOString(), ...s };
}
