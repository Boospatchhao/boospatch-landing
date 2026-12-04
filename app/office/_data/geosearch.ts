/* ==========================================================================
   주소·장소 검색 (server-only) — VWorld 검색 API. 키는 서버에서만 쓴다 (VWORLD_API_KEY).
   주소(지번, 도로명)와 장소(역, 건물명)를 서울 범위 안에서 찾는다.
   실패는 빈 결과로 삼키지 않고 failed 로 알려 준다.
   ========================================================================== */
import type { SearchItem } from '../_lib/types.ts';

const SEOUL_BBOX = '126.76,37.41,127.19,37.72';
const TIMEOUT_MS = 2500;
const cache = new Map<string, { at: number; value: { items: SearchItem[]; failed: boolean } }>();

interface VItem { title?: string; address?: { road?: string; parcel?: string }; point?: { x?: string; y?: string } }

async function call(query: string, type: 'address' | 'place', category?: 'parcel' | 'road'): Promise<VItem[] | null> {
  const key = process.env.VWORLD_API_KEY;
  if (!key) return null;
  const u = new URL('https://api.vworld.kr/req/search');
  u.search = new URLSearchParams({
    service: 'search', request: 'search', version: '2.0', crs: 'EPSG:4326', size: '5', page: '1', format: 'json',
    query, type, bbox: SEOUL_BBOX, key, ...(category ? { category } : {}),
  }).toString();
  try {
    const r = await fetch(u, { headers: { Referer: 'http://localhost:3000' }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    const status = j?.response?.status;
    if (status === 'NOT_FOUND') return [];
    if (status !== 'OK') return null;
    return j.response.result?.items ?? [];
  } catch {
    return null;
  }
}

const short = (s: string | undefined) => (s ?? '').replace(/^서울특별시\s*/, '').trim();

export async function searchPlaces(q: string): Promise<{ items: SearchItem[]; failed: boolean }> {
  const hit = cache.get(q);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.value;
  const [parcel, road, place] = await Promise.all([call(q, 'address', 'parcel'), call(q, 'address', 'road'), call(q, 'place')]);
  const items: SearchItem[] = [];
  const seen = new Set<string>();
  const push = (label: string, sub: string | null, it: VItem, type: SearchItem['type']) => {
    const lng = Number(it.point?.x), lat = Number(it.point?.y);
    if (!label || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const k = `${label}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
    if (seen.has(k)) return;
    seen.add(k);
    items.push({ label, sub, lat, lng, buildingId: null, type });
  };
  for (const it of place ?? []) push(it.title ?? '', short(it.address?.road) || short(it.address?.parcel) || null, it, 'place');
  for (const it of parcel ?? []) push(short(it.address?.parcel), short(it.address?.road) || null, it, 'address');
  for (const it of road ?? []) push(short(it.address?.road), short(it.address?.parcel) || null, it, 'address');
  const value = { items: items.slice(0, 8), failed: parcel == null && road == null && place == null };
  if (!value.failed) {
    cache.set(q, { at: Date.now(), value });
    if (cache.size > 200) cache.delete(cache.keys().next().value as string);
  }
  return value;
}
