'use client';
/* ==========================================================================
   화면 상태 훅
   · useLocation   주소(경로 + 쿼리)가 단일 출처. 뒤로 가기로 복원된다
                   (app/redev/_lib/useUrlFilter.ts 와 같은 방식에 경로를 더했다)
   · useFavorites  관심 건물. 로그인이 없어 기기(localStorage)에 저장한다
   · useWide       1200 이상이면 데스크톱 구조, 아니면 모바일 구조 (기획서 8-2)
   ========================================================================== */
import { useCallback, useMemo, useSyncExternalStore } from 'react';

const EVT = 'office:urlchange';
function subscribeUrl(cb: () => void) {
  window.addEventListener('popstate', cb);
  window.addEventListener(EVT, cb);
  return () => { window.removeEventListener('popstate', cb); window.removeEventListener(EVT, cb); };
}
const urlSnapshot = () => `${window.location.pathname}${window.location.search}`;

export type UrlMode = 'push' | 'replace';
export function useLocation(initialPath: string) {
  const url = useSyncExternalStore(subscribeUrl, urlSnapshot, () => initialPath);
  const [pathname, search = ''] = url.split('?');
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const navigate = useCallback((path: string, next: URLSearchParams, mode: UrlMode) => {
    const q = next.toString();
    const to = `${path}${q ? `?${q}` : ''}`;
    if (to === urlSnapshot()) return;
    try {
      if (mode === 'push') window.history.pushState(null, '', to);
      else window.history.replaceState(null, '', to);
    } catch {
      return;   // 라우터가 아직 준비되지 않았으면 이번 쓰기는 건너뛴다. 다음 지도 이동 때 다시 쓴다
    }
    window.dispatchEvent(new Event(EVT));
  }, []);
  return { pathname, params, navigate };
}

const FAV_KEY = 'office.favs';
const FAV_EVT = 'office:favs';
let favCache: { raw: string | null; set: Set<number> } = { raw: '', set: new Set() };
function favSnapshot(): Set<number> {
  let raw: string | null = null;
  try { raw = window.localStorage.getItem(FAV_KEY); } catch { /* 저장소를 못 쓰는 환경 */ }
  if (raw !== favCache.raw) {
    let ids: number[] = [];
    try { ids = raw ? (JSON.parse(raw) as number[]).filter((x) => Number.isInteger(x)) : []; } catch { ids = []; }
    favCache = { raw, set: new Set(ids) };
  }
  return favCache.set;
}
const EMPTY: Set<number> = new Set();
function subscribeFav(cb: () => void) {
  window.addEventListener('storage', cb);
  window.addEventListener(FAV_EVT, cb);
  return () => { window.removeEventListener('storage', cb); window.removeEventListener(FAV_EVT, cb); };
}
export function useFavorites() {
  const favs = useSyncExternalStore(subscribeFav, favSnapshot, () => EMPTY);
  const toggle = useCallback((id: number): boolean => {
    const next = new Set(favSnapshot());
    const on = !next.has(id);
    if (on) next.add(id); else next.delete(id);
    try { window.localStorage.setItem(FAV_KEY, JSON.stringify([...next])); } catch { /* 저장 실패는 조용히 넘어간다 */ }
    window.dispatchEvent(new Event(FAV_EVT));
    return on;
  }, []);
  return { favs, toggle };
}

const WIDE = '(min-width: 1200px)';
function subscribeWide(cb: () => void) {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
/** 서버 렌더는 데스크톱 구조로 그리고, 붙은 뒤 실제 폭으로 바꾼다 */
export function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => true);
}
