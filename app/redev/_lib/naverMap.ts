/* ==========================================================================
   Naver Maps JS v3 로더 — 문서당 1회만 로드
   키: NEXT_PUBLIC_NAVER_MAP_CLIENT_ID (네이버 클라우드 플랫폼 Maps 동적 지도)
   레포 기존 컨벤션(components/NaverMap.tsx, bubble-map/useNaverMap.ts) 동일:
   신규 `ncpKeyId` 우선, 실패 시 구버전 `ncpClientId` 폴백
   ========================================================================== */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    naver?: any;
    __naverMapLoading?: Promise<void>;
  }
}

export const NAVER_MAP_CLIENT_ID = process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID ?? '';

export function loadNaverMaps(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.naver?.maps) return Promise.resolve();
  if (window.__naverMapLoading) return window.__naverMapLoading;
  if (!NAVER_MAP_CLIENT_ID) return Promise.reject(new Error('NAVER_MAP_KEY_MISSING'));

  window.__naverMapLoading = new Promise<void>((resolve, reject) => {
    const urls = [
      // panorama: 오피스/건물 상세의 거리뷰 (submodule 을 같이 불러온다)
      `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${NAVER_MAP_CLIENT_ID}&submodules=panorama`,
      `https://oapi.map.naver.com/openapi/v3/maps.js?ncpClientId=${NAVER_MAP_CLIENT_ID}&submodules=panorama`,
    ];
    let idx = 0;
    const tryLoad = () => {
      if (idx >= urls.length) { reject(new Error('NAVER_SDK_LOAD_FAILED')); return; }
      const s = document.createElement('script');
      s.src = urls[idx];
      s.async = true;
      s.onload = () => { if (window.naver?.maps) resolve(); else { idx++; tryLoad(); } };
      s.onerror = () => { idx++; tryLoad(); };
      document.head.appendChild(s);
    };
    tryLoad();
  });
  return window.__naverMapLoading;
}

export {};
