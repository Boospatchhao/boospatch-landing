/* ==========================================================================
   주소·장소 검색 (server-only) — VWorld 검색 API. 키는 서버에서만 쓴다 (VWORLD_API_KEY).
   주소(지번, 도로명)와 장소(역, 건물명)를 서울 범위 안에서 찾는다.
   실패는 빈 결과로 삼키지 않고 failed 로 알려 준다.
   ========================================================================== */
import type { SearchItem } from '../_lib/types.ts';

const SEOUL_BBOX = '126.76,37.41,127.19,37.72';
const TIMEOUT_MS = 2500;
const cache = new Map<string, { at: number; value: { items: SearchItem[]; failed: boolean } }>();

interface VItem { title?: string; category?: string; address?: { road?: string; parcel?: string }; point?: { x?: string; y?: string } }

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

/* 지하철역 — 서울 열린데이터광장 역사마스터 정보 (SEOUL_OPENAPI_KEY). 하루에 한 번만 받는다 */
interface Station { name: string; line: string; lat: number; lng: number }
let stationCache: { at: number; list: Station[] } | null = null;
async function stations(): Promise<Station[]> {
  if (stationCache && Date.now() - stationCache.at < 24 * 3600_000) return stationCache.list;
  const key = process.env.SEOUL_OPENAPI_KEY;
  if (!key) return [];
  try {
    const r = await fetch(`http://openapi.seoul.go.kr:8088/${key}/json/subwayStationMaster/1/1000/`, { signal: AbortSignal.timeout(4000), cache: 'no-store' });
    const rows: Record<string, string>[] = (await r.json())?.subwayStationMaster?.row ?? [];
    const list = rows.map((x) => ({ name: x.BLDN_NM, line: x.ROUTE, lat: Number(x.LAT), lng: Number(x.LOT) }))
      .filter((x) => x.name && Number.isFinite(x.lat) && Number.isFinite(x.lng) && x.lat > 37.41 && x.lat < 37.72 && x.lng > 126.76 && x.lng < 127.19);
    if (list.length) stationCache = { at: Date.now(), list };
    return list;
  } catch {
    return [];
  }
}
async function searchStations(q: string): Promise<SearchItem[]> {
  const name = q.replace(/\s+/g, '').replace(/역$/, '');
  if (!name) return [];
  const hit = (await stations()).filter((s) => s.name.replace(/역$/, '').startsWith(name));
  // 같은 역의 노선을 한 줄로 묶는다
  const by = new Map<string, { lat: number; lng: number; lines: string[] }>();
  for (const s of hit) {
    const k = s.name.replace(/역$/, '');
    const cur = by.get(k) ?? { lat: s.lat, lng: s.lng, lines: [] };
    if (!cur.lines.includes(s.line)) cur.lines.push(s.line);
    by.set(k, cur);
  }
  return [...by.entries()].sort((a, b) => a[0].length - b[0].length).slice(0, 3)
    .map(([k, v]) => ({ label: `${k}역`, sub: v.lines.join(' · '), lat: v.lat, lng: v.lng, buildingId: null, type: 'place' as const }));
}

const short = (s: string | undefined) => (s ?? '').replace(/^서울특별시\s*/, '').trim();

export async function searchPlaces(q: string): Promise<{ items: SearchItem[]; failed: boolean }> {
  const hit = cache.get(q);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.value;
  const [parcel, road, place, subway] = await Promise.all([call(q, 'address', 'parcel'), call(q, 'address', 'road'), call(q, 'place'), searchStations(q)]);
  const items: SearchItem[] = [...subway];
  const seen = new Set<string>();
  const push = (label: string, sub: string | null, it: VItem, type: SearchItem['type']) => {
    const lng = Number(it.point?.x), lat = Number(it.point?.y);
    if (!label || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const k = `${label}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
    if (seen.has(k)) return;
    seen.add(k);
    items.push({ label, sub, lat, lng, buildingId: null, type });
  };
  for (const it of parcel ?? []) push(short(it.address?.parcel), short(it.address?.road) || null, it, 'address');
  for (const it of road ?? []) push(short(it.address?.road), short(it.address?.parcel) || null, it, 'address');
  // 장소는 주소 뒤에. 역이 이미 있으면 같은 이름의 철도시설은 건너뛴다
  for (const it of place ?? []) {
    if (subway.length && (it.category ?? '').includes('철도')) continue;
    push(it.title ?? '', short(it.address?.road) || short(it.address?.parcel) || null, it, 'place');
  }
  const value = { items: items.slice(0, 8), failed: parcel == null && road == null && place == null };
  if (!value.failed) {
    cache.set(q, { at: Date.now(), value });
    if (cache.size > 200) cache.delete(cache.keys().next().value as string);
  }
  return value;
}
