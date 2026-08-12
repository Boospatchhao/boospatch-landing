/* ==========================================================================
   fetch 레이어 — 실 API 전환 시 BASE 만 교체하면 되도록 분리
   ========================================================================== */
import type {
  Zone, ZoneTrade, ZoneBrief, ZoneListingsResponse, AnalyzeRequest, AnalyzeResult,
} from './types';

const BASE = '/api/redev';

async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json() as Promise<T>;
}

export interface Bbox { swLng: number; swLat: number; neLng: number; neLat: number }

export function fetchZones(bbox: Bbox | null, signal?: AbortSignal): Promise<Zone[]> {
  const q = bbox ? `?bbox=${bbox.swLng},${bbox.swLat},${bbox.neLng},${bbox.neLat}` : '';
  return get<Zone[]>(`${BASE}/zones${q}`, signal);
}

export function fetchTrades(zoneId: string, signal?: AbortSignal): Promise<ZoneTrade[]> {
  return get<ZoneTrade[]>(`${BASE}/zones/${encodeURIComponent(zoneId)}/trades`, signal);
}

export function fetchBrief(zoneId: string, signal?: AbortSignal): Promise<ZoneBrief> {
  return get<ZoneBrief>(`${BASE}/zones/${encodeURIComponent(zoneId)}/brief`, signal);
}

export function fetchListings(zoneId: string, signal?: AbortSignal): Promise<ZoneListingsResponse> {
  return get<ZoneListingsResponse>(`${BASE}/zones/${encodeURIComponent(zoneId)}/listings`, signal);
}

/** 쿼터는 서버에 저장하지 않는다 — 클라이언트 사용량을 헤더로 전달 */
export async function analyzeListing(
  req: AnalyzeRequest,
  ctx: { used: number; isMember: boolean },
  signal?: AbortSignal,
): Promise<AnalyzeResult> {
  const res = await fetch(`${BASE}/analyze-listing`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-redev-analyze-used': String(ctx.used),
      'x-redev-member': String(ctx.isMember),
    },
    body: JSON.stringify(req),
    signal,
  });
  if (!res.ok) throw new Error(`${res.status} analyze-listing`);
  return res.json() as Promise<AnalyzeResult>;
}
