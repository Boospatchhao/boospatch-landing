/* ==========================================================================
   주변 금융 지점 정리 (기획서 12-6, 13-5). 카카오 로컬 API 응답을 받아 걸러내는 순수 함수.
     · 찾기: 카테고리 BK9 + 키워드 (증권, 투자증권, 금융투자, WM, PB, 저축은행, 새마을금고, 신협, 농협, 수협, 축협)
     · 구분: 카카오 카테고리 이름은 '금융'인지만 보고, 은행(외국은행 지점 포함) / 증권사 / 저축은행 / 상호금융은 이름 사전으로 정한다
     · ATM, 자동화, 365, 무인 이 들어간 곳은 뺀다. 같은 장소 id 는 한 번만. 은행·증권 복합점포는 증권사 + '복합'
   ========================================================================== */

export interface KakaoPlace {
  id: string; place_name: string; category_name: string; category_group_code?: string;
  x: string; y: string; road_address_name?: string; address_name?: string; distance?: string; place_url?: string;
}
export type BranchKind = 'bank' | 'securities' | 'savings' | 'coop';
export const BRANCH_KINDS: BranchKind[] = ['bank', 'securities', 'savings', 'coop'];
export interface Branch {
  id: string; name: string; brand: string; kind: BranchKind; composite: boolean;   // composite: 은행·증권 복합점포 (증권사로 센다)
  lat: number; lng: number; address: string | null; distanceM: number; url: string | null;
}
export interface BranchSummary {
  branches: Branch[];
  counts: Record<BranchKind, number>;
  nearest: Record<BranchKind, number | null>;
  securities: number; banks: number;                       // 입지 결론 조건 5번은 이 둘만 본다 (13-5)
  nearestSecuritiesM: number | null; nearestBankM: number | null;
  brands: { brand: string; kind: BranchKind; count: number }[];
}

/** 이름 사전 (app/office/_data/finance-dictionary.json). 서버가 읽어 넘겨준다 */
export interface FinanceDictionary {
  exclude: string[]; composite: string[];
  compositeBrands: { brand: string; match: string[] }[];
  rules: { kind: BranchKind; brand: string; match: string[] }[];
  keywords: string[];
  securitiesFallback?: boolean;   // 사전에 없는 '…증권' 은 그 낱말을 브랜드로 증권사에 넣는다
  foreignBankCategory?: string;   // 사전에 없는 외국은행: 카카오 카테고리에 이 마디가 있으면 은행
}

/** 장소 하나를 구분한다 (기획서 13-5). 카테고리 이름은 '금융'인지만 보고, 구분은 이름 사전으로 정한다. 맞는 게 없으면 null */
export function classify(p: KakaoPlace, dict: FinanceDictionary): { kind: BranchKind; brand: string; composite: boolean } | null {
  const name = p.place_name ?? '';
  if (!/금융/.test(p.category_name ?? '')) return null;
  if (dict.exclude.some((w) => name.includes(w))) return null;
  const has = (ws: string[]) => ws.some((w) => name.includes(w));
  const cb = dict.compositeBrands.find((r) => has(r.match));
  if (cb) return { kind: 'securities', brand: cb.brand, composite: true };
  const hit = dict.rules.find((r) => has(r.match));
  if (!hit) {
    const words = name.split(/\s+/);
    const sec = dict.securitiesFallback ? words.find((w) => /증권$/.test(w) && w.length > 2) : undefined;
    if (sec) return { kind: 'securities', brand: sec, composite: false };
    // 외국은행 지점 (대표 요청 2026-12-07): 사전에 없어도 카카오가 외국은행으로 분류했으면 은행으로 센다
    if (dict.foreignBankCategory && (p.category_name ?? '').split('>').map((x) => x.trim()).includes(dict.foreignBankCategory)) {
      return { kind: 'bank', brand: words.find((w) => /은행$/.test(w)) ?? words[0], composite: false };
    }
    return null;
  }
  // 은행 이름이 맞았어도 이름에 '은행'은 없고 '…증권'이 있으면 그 회사의 증권 법인이다 (예: 크레디아그리콜 아시아증권)
  if (hit.kind === 'bank' && !name.includes('은행')) {
    const sec = name.split(' ').find((w) => w.endsWith('증권') && w.length > 2);
    if (sec) return { kind: 'securities', brand: sec, composite: false };
  }
  // 은행·증권 복합점포: 이름에 은행과 증권사가 같이 있거나 '복합점포' 표시가 있으면 증권사로 센다
  if (hit.kind === 'bank' || hit.kind === 'securities') {
    const sec = dict.rules.find((r) => r.kind === 'securities' && has(r.match));
    const bank = dict.rules.find((r) => r.kind === 'bank' && has(r.match));
    if (sec && (bank || has(dict.composite))) return { kind: 'securities', brand: sec.brand, composite: true };
  }
  return { kind: hit.kind, brand: hit.brand, composite: false };
}

/** 여러 검색 결과를 합쳐 정리한다. 같은 장소 id 는 한 번만. center 는 거리 계산 기준 */
export function summarizeBranches(places: KakaoPlace[], dict: FinanceDictionary,
  center: { lat: number; lng: number }, radiusM: number): BranchSummary {
  const seen = new Set<string>();
  const out: Branch[] = [];
  for (const p of places) {
    if (seen.has(p.id)) continue;
    const lat = Number(p.y), lng = Number(p.x);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const d = distanceM(center.lat, center.lng, lat, lng);
    if (d > radiusM) continue;
    const c = classify(p, dict);
    if (!c) continue;
    seen.add(p.id);
    out.push({
      id: p.id, name: p.place_name, brand: c.brand, kind: c.kind, composite: c.composite, lat, lng,
      address: p.road_address_name || p.address_name || null, distanceM: Math.round(d), url: p.place_url || null,
    });
  }
  out.sort((a, b) => a.distanceM - b.distanceM);
  const of = (k: BranchKind) => out.filter((b) => b.kind === k);
  const counts = Object.fromEntries(BRANCH_KINDS.map((k) => [k, of(k).length])) as Record<BranchKind, number>;
  const nearest = Object.fromEntries(BRANCH_KINDS.map((k) => [k, of(k)[0]?.distanceM ?? null])) as Record<BranchKind, number | null>;
  const count = new Map<string, { brand: string; kind: BranchKind; count: number }>();
  for (const b of out) {
    const key = `${b.kind}:${b.brand}`;
    const cur = count.get(key) ?? { brand: b.brand, kind: b.kind, count: 0 };
    cur.count += 1;
    count.set(key, cur);
  }
  const rank = (k: BranchKind) => ['securities', 'bank', 'savings', 'coop'].indexOf(k);
  return {
    branches: out, counts, nearest,
    securities: counts.securities, banks: counts.bank,
    nearestSecuritiesM: nearest.securities, nearestBankM: nearest.bank,
    // 지점이 많은 브랜드부터. 같으면 증권사, 은행, 저축은행, 상호금융 순
    brands: [...count.values()].sort((a, b) => b.count - a.count || rank(a.kind) - rank(b.kind)),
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
