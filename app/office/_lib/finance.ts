/* ==========================================================================
   주변 금융 지점 정리 (기획서 12-6). 카카오 로컬 API 응답을 받아 걸러내는 순수 함수.
     · 은행: 카테고리 그룹 BK9. ATM 만 있는 곳은 이름과 카테고리 이름으로 거른다
     · 증권사: 키워드 "증권". 카테고리 이름에 증권이 없는 결과는 버린다
     · 자산관리 센터: 키워드 "PB센터", "WM센터". 장소 id 로 중복을 없앤다
     · 브랜드 이름은 장소 이름에서 뽑는다: "삼성증권 강남금융센터" → 삼성증권
   ========================================================================== */

export interface KakaoPlace {
  id: string; place_name: string; category_name: string; category_group_code?: string;
  x: string; y: string; road_address_name?: string; address_name?: string; distance?: string; place_url?: string;
}
export type BranchKind = 'securities' | 'bank';
export interface Branch {
  id: string; name: string; brand: string; kind: BranchKind;
  lat: number; lng: number; address: string | null; distanceM: number; url: string | null;
}
export interface BranchSummary {
  branches: Branch[];
  securities: number; banks: number;
  nearestSecuritiesM: number | null; nearestBankM: number | null;
  brands: { brand: string; kind: BranchKind; count: number }[];
}

const ATM = /ATM|365\s*코너|자동화\s*(기기|코너)|현금\s*지급기|무인\s*점포|디지털\s*라운지|STM/i;

/** 은행 지점인지 (ATM, 무인 코너 제외) */
export function isBankBranch(p: KakaoPlace): boolean {
  if (!p.category_name.includes('은행')) return false;
  return !ATM.test(p.place_name) && !ATM.test(p.category_name);
}
/** 증권사 지점인지: 카테고리 이름에 증권이 있어야 한다 */
export function isSecuritiesBranch(p: KakaoPlace): boolean {
  return p.category_name.includes('증권') && !ATM.test(p.place_name);
}

/** 장소 이름에서 브랜드를 뽑는다 */
export function brandOf(name: string, categoryName = ''): string {
  // 카테고리 마지막 마디가 브랜드인 경우가 많다: '금융,보험 > 금융서비스 > 은행 > 신한은행'
  const leaf = categoryName.split('>').map((s) => s.trim()).filter(Boolean).pop() ?? '';
  if (/(은행|증권|금융투자|투자증권)$/.test(leaf) && !/^(은행|증권|증권사|투자증권|금융서비스)$/.test(leaf)) return normalizeBrand(leaf);
  const first = name.trim().split(/\s+/)[0] ?? name;
  const m = /^(.*?(?:투자증권|금융투자|증권|은행|금고|수협|농협|신협|새마을금고|우체국))/.exec(first);
  return normalizeBrand(m ? m[1] : first);
}
const ALIAS: Record<string, string> = { 'KB국민은행': '국민은행', 'NH농협은행': '농협은행', 'IBK기업은행': '기업은행', 'KDB산업은행': '산업은행', 'SC제일은행': '제일은행', 'Sh수협은행': '수협은행' };
const normalizeBrand = (b: string) => ALIAS[b] ?? b;

/** 여러 검색 결과를 합쳐 정리한다. center 는 거리 계산 기준 */
export function summarizeBranches(input: { banks: KakaoPlace[]; securities: KakaoPlace[]; wealth: KakaoPlace[] },
  center: { lat: number; lng: number }, radiusM: number): BranchSummary {
  const seen = new Set<string>();
  const out: Branch[] = [];
  const add = (p: KakaoPlace, kind: BranchKind) => {
    if (seen.has(p.id)) return;
    const lat = Number(p.y), lng = Number(p.x);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const d = distanceM(center.lat, center.lng, lat, lng);
    if (d > radiusM) return;
    seen.add(p.id);
    out.push({
      id: p.id, name: p.place_name, brand: brandOf(p.place_name, p.category_name), kind, lat, lng,
      address: p.road_address_name || p.address_name || null, distanceM: Math.round(d), url: p.place_url || null,
    });
  };
  for (const p of input.securities) if (isSecuritiesBranch(p)) add(p, 'securities');
  for (const p of input.banks) if (isBankBranch(p)) add(p, 'bank');
  // 자산관리 센터는 은행이나 증권사 소속일 때만 넣는다
  for (const p of input.wealth) {
    if (isSecuritiesBranch(p)) add(p, 'securities');
    else if (isBankBranch(p)) add(p, 'bank');
  }
  out.sort((a, b) => a.distanceM - b.distanceM);
  const of = (k: BranchKind) => out.filter((b) => b.kind === k);
  const count = new Map<string, { brand: string; kind: BranchKind; count: number }>();
  for (const b of out) {
    const key = `${b.kind}:${b.brand}`;
    const cur = count.get(key) ?? { brand: b.brand, kind: b.kind, count: 0 };
    cur.count += 1;
    count.set(key, cur);
  }
  return {
    branches: out,
    securities: of('securities').length, banks: of('bank').length,
    nearestSecuritiesM: of('securities')[0]?.distanceM ?? null, nearestBankM: of('bank')[0]?.distanceM ?? null,
    brands: [...count.values()].sort((a, b) => (a.kind === b.kind ? b.count - a.count : a.kind === 'securities' ? -1 : 1)),
  };
}

export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** 같은 좌표로 볼 단위로 반올림 (캐시 키) */
export function roundCoord(lat: number, lng: number, meters: number): { lat: number; lng: number } {
  const dLat = meters / 111_000;
  const rLat = Math.round(lat / dLat) * dLat;
  // 경도 칸 크기는 반올림한 위도로 잡는다. 원래 위도로 잡으면 가까운 두 점의 칸이 미세하게 어긋난다
  const dLng = meters / (111_000 * Math.cos((rLat * Math.PI) / 180));
  return { lat: rLat, lng: Math.round(lng / dLng) * dLng };
}

/** 45건을 넘는 지역: 반경을 감싸는 정사각형을 네 구역으로 나눈다 (카카오 rect = 서,남,동,북).
    원 대신 사각형으로 나누면 빈틈이 없다. 결과는 중심에서 반경 안인 것만 남긴다 */
export function quadrantRects(lat: number, lng: number, radiusM: number): string[] {
  const dLat = radiusM / 111_000, dLng = radiusM / (111_000 * Math.cos((lat * Math.PI) / 180));
  const f = (v: number) => v.toFixed(6);
  return [
    [lng - dLng, lat, lng, lat + dLat], [lng, lat, lng + dLng, lat + dLat],
    [lng - dLng, lat - dLat, lng, lat], [lng, lat - dLat, lng + dLng, lat],
  ].map((r) => r.map(f).join(','));
}
