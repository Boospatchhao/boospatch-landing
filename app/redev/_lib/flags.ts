/* ==========================================================================
   피처 플래그 (기획서 v1.3 §0) — 두 플래그는 완전히 분리되어야 한다.
   - FF_REDEV_MAP      off → /redev 전체 404 + GNB 탭 숨김
   - FF_REDEV_LISTINGS off → 매물 탭 "[출시 예정]" 뱃지만, 수집 API 미호출
                             (지도·실거래·브리핑·분석기는 무영향)
   NEXT_PUBLIC_* 는 빌드 타임 치환이라 리터럴 접근이 필요하다.
   ========================================================================== */
const on = (v: string | undefined) => v === 'true' || v === '1';

export const FF_REDEV_MAP = on(process.env.NEXT_PUBLIC_FF_REDEV_MAP);
export const FF_REDEV_LISTINGS = on(process.env.NEXT_PUBLIC_FF_REDEV_LISTINGS);
