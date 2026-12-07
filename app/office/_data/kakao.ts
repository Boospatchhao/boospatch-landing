/* ==========================================================================
   카카오 로컬 API (server-only) — 주변 금융 지점 (기획서 12-6)
   · 호출은 반드시 서버에서. REST 키(KAKAO_REST_API_KEY)를 브라우저로 내려보내지 않는다
   · 응답은 DB 에 저장하지 않는다. 같은 좌표(50m 단위)와 반경은 메모리에 10분만 둔다 (12-12 3번 기본값)
   · 키가 없거나 호출이 실패하면 available:false — 화면은 '자료 없음', 조건 5번은 분모에서 빠진다
   ========================================================================== */
import { FINANCE } from '../_lib/constants.ts';
import { quadrantRects, roundCoord, summarizeBranches, type FinanceDictionary, type KakaoPlace } from '../_lib/finance.ts';
import dictJson from './finance-dictionary.json';

/** 금융 지점 이름 사전 (13-5). 운영에서 이 JSON 만 고친다 */
export const DICT = dictJson as unknown as FinanceDictionary;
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
    // 45건에서 잘려도 마지막 쪽은 is_end=true 로 온다. 잘렸는지는 전체 건수로 본다
    const capped = res.meta.total_count > res.meta.pageable_count;
    if (res.meta.is_end || p === FINANCE.maxPages) return { docs, capped };
  }
  return { docs, capped: false };
}

const ZERO = { bank: 0, securities: 0, savings: 0, coop: 0 };
const NONE = { bank: null, securities: null, savings: null, coop: null };
const unavailable = (radiusM: number): FinanceResponse => ({
  available: false, radiusM, fetchedAt: null, securities: 0, banks: 0, nearestSecuritiesM: null, nearestBankM: null,
  counts: { ...ZERO }, nearest: { ...NONE }, brands: [], branches: [],
});

/** 한 검색 + 45건에서 잘렸으면 네 구역으로 나눠 다시 (12-6, 13-5: 키워드마다). 구역도 잘리면 또 나눈다 (최대 3번) */
async function search(path: string, params: Record<string, string>, c: { lat: number; lng: number }, radiusM: number, key: string): Promise<KakaoPlace[]> {
  const around = { x: String(c.lng), y: String(c.lat), radius: String(radiusM), sort: 'distance' };
  const first = await all(path, { ...around, ...params }, key);
  if (!first.capped) return first.docs;
  const inRect = async (rect: string, depth: number): Promise<KakaoPlace[]> => {
    const r = await all(path, { ...params, rect }, key);
    if (!r.capped || depth >= 3) return r.docs;
    const [x1, y1, x2, y2] = rect.split(',').map(Number);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, f = (v: number) => v.toFixed(6);
    const subs = [[x1, y1, mx, my], [mx, y1, x2, my], [x1, my, mx, y2], [mx, my, x2, y2]].map((q) => q.map(f).join(','));
    return [...r.docs, ...(await Promise.all(subs.map((q) => inRect(q, depth + 1)))).flat()];
  };
  const parts = await Promise.all(quadrantRects(c.lat, c.lng, radiusM).map((rect) => inRect(rect, 1)));
  return [...first.docs, ...parts.flat()];
}

export async function financeBranches(lat: number, lng: number, radiusM: number = FINANCE.radiusM): Promise<FinanceResponse> {
  const key = process.env.KAKAO_REST_API_KEY;
  const c = roundCoord(lat, lng, FINANCE.roundM);
  if (!key) return process.env.OFFICE_FINANCE_FIXTURE === '1' ? fixture(c, radiusM) : unavailable(radiusM);
  const ck = `${c.lat.toFixed(5)},${c.lng.toFixed(5)},${radiusM}`;
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < FINANCE.cacheMs) return hit.value;
  try {
    const found = await Promise.all([
      search('category.json', { category_group_code: 'BK9' }, c, radiusM, key),
      ...DICT.keywords.map((q) => search('keyword.json', { query: q }, c, radiusM, key)),
    ]);
    const s = summarizeBranches(found.flat(), DICT, c, radiusM);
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
  const SEC = '금융,보험 > 금융서비스 > 증권';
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
  const extra = [
    at('v1', 'OK저축은행 [가짜]지점', '금융,보험 > 금융서비스 > 저축은행', -330, 60), at('c1', '강남새마을금고 [가짜]본점', '금융,보험 > 금융서비스 > 새마을금고', 180, -300),
    at('c2', '서울농협 [가짜]지점', `${BANK} > 농협`, -120, 260), at('c3', '하나로마트 [가짜]점', '가정,생활 > 슈퍼마켓', 10, 10),
  ];
  const s = summarizeBranches([...banks, ...securities, ...extra], DICT, c, radiusM);
  return { available: true, radiusM, fetchedAt: new Date().toISOString(), ...s };
}
