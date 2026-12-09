'use client';
/* /api/office 호출. 같은 요청의 응답은 메모리에 잠깐 캐시한다 (기획서 8-5) */
import { MAP, type StationMarker } from './constants.ts';
import { serializeFilter, type OfficeFilter } from './filters.ts';
import { deviceId } from '@/app/redev/_lib/device';
import type { AreaBlock, AreaItem, AreaSummary, BuildingDetail, FinanceResponse, ListResponse, PinsResponse, PopulationGrid, PopulationTrades, SearchItem } from './types.ts';

export interface Bbox { swLat: number; swLng: number; neLat: number; neLng: number }
/** 범위를 조금 거칠게 맞춰 같은 화면의 재조회가 캐시에 걸리게 한다 */
export const bboxParam = (b: Bbox) => [b.swLng, b.swLat, b.neLng, b.neLat].map((v) => v.toFixed(4)).join(',');

const cache = new Map<string, Promise<unknown>>();
async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  const hit = cache.get(url);
  if (hit) return hit as Promise<T>;
  // 조회는 목록 썸네일(지도 그림)보다 먼저 보낸다. 브라우저가 주소당 동시 요청 수를 제한할 때 그림 뒤에 줄 서지 않게 (2026-12-09)
  const p = fetch(url, { signal, priority: 'high' } as RequestInit).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json() as Promise<T>;
  });
  cache.set(url, p);
  p.catch(() => cache.delete(url));
  if (cache.size > MAP.cacheSize) cache.delete(cache.keys().next().value as string);
  return p;
}
export const clearApiCache = () => cache.clear();

const withFilter = (f: OfficeFilter, extra: Record<string, string>) => {
  const sp = serializeFilter(f);
  for (const [k, v] of Object.entries(extra)) sp.set(k, v);
  return sp.toString();
};

export const api = {
  areas: (level: 'gu' | 'dong', b: Bbox | null, s?: AbortSignal) =>
    get<{ outOfService: boolean; areas: AreaItem[] }>(`/api/office/areas?level=${level}${b ? `&bbox=${bboxParam(b)}` : ''}`, s),
  summary: (lat: number, lng: number, level: string, s?: AbortSignal) =>
    get<AreaSummary>(`/api/office/areas/summary?lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}&level=${level}`, s),
  pins: (b: Bbox, f: OfficeFilter, zoom: number, s?: AbortSignal) => get<PinsResponse>(`/api/office/buildings/pins?${withFilter(f, { bbox: bboxParam(b), z: String(Math.round(zoom)) })}`, s),
  list: (b: Bbox, f: OfficeFilter, cursor: string | null, s?: AbortSignal) =>
    get<ListResponse>(`/api/office/buildings?${withFilter(f, { bbox: bboxParam(b), ...(cursor ? { cursor } : {}) })}`, s),
  count: (f: OfficeFilter, s?: AbortSignal) => get<{ count: number; unknown?: { zoning: number | null; road: number | null } }>(`/api/office/buildings/count?${withFilter(f, {})}`, s),
  detail: (id: number, s?: AbortSignal) => get<BuildingDetail>(`/api/office/buildings/${id}`, s),
  area: (id: number, s?: AbortSignal) => get<AreaBlock>(`/api/office/buildings/${id}/area`, s),
  finance: (id: number, s?: AbortSignal) => get<FinanceResponse>(`/api/office/buildings/${id}/finance-branches`, s),
  financeAt: (lat: number, lng: number, s?: AbortSignal) =>
    get<FinanceResponse & { outOfService?: boolean }>(`/api/office/finance-branches?lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}`, s),
  populationTrades: (b: Bbox, daytype: 'wd' | 'we', s?: AbortSignal) =>
    get<PopulationTrades>(`/api/office/areas/population-trade?bbox=${bboxParam(b)}&daytype=${daytype}`, s),
  population: (b: Bbox, daytype: 'wd' | 'we', s?: AbortSignal) =>
    get<PopulationGrid>(`/api/office/areas/population-grid?bbox=${bboxParam(b)}&daytype=${daytype}`, s),
  stations: (b: Bbox, s?: AbortSignal) => get<{ stations: StationMarker[] }>(`/api/office/stations?bbox=${bboxParam(b)}`, s),
  search: (q: string, s?: AbortSignal) => get<{ items: SearchItem[]; partial?: boolean }>(`/api/office/search?q=${encodeURIComponent(q)}`, s),

  async rentReport(id: number, body: { floor: string; deposit: number | null; rent: number; fee: number | null; contractYm: string | null }) {
    const r = await fetch(`/api/office/buildings/${id}/rent-reports`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, deviceId: deviceId() }),
    });
    return { ok: r.ok, status: r.status, body: (await r.json().catch(() => ({}))) as { field?: string } };
  },
  /** 조사 요청 (13-6 으로 화면에서 뺐다. 서버 경로는 남겨 둔다) */
  async surveyRequest(dongCode: string) {
    const r = await fetch('/api/office/survey-requests', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dongCode, deviceId: deviceId() }),
    });
    cache.clear();
    return { ok: r.ok, status: r.status };
  },
};
