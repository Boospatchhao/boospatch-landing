/* ==========================================================================
   mock — 네이버부동산 수집 매물 (상도21 · 5건)
   원문 최소 보관 원칙: 설명글·사진·중개사무소명 필드는 존재하지 않는다.
   ========================================================================== */
import type { ZoneListing } from '../_lib/types';

/** 수집 시각 — 상대시간 배너용. 실 API 전환 시 서버 값으로 대체 */
export const COLLECTED_AT = '2026-08-12T04:00:00+09:00';

export const LISTINGS: Record<string, ZoneListing[]> = {
  'seoul-dongjak-sangdo21': [
    {
      listing_id: 'nv-2211039481', zone_id: 'seoul-dongjak-sangdo21', kind: '다세대',
      price_100m: 6.8, exclusive_py: 12.4, floor: '3층', approval_year: 2016,
      jibun_masked: '상도동 24**',
      outlink: 'https://new.land.naver.com/houses?articleNo=2211039481',
      collected_at: COLLECTED_AT,
      locked_metrics: { cho_tu: 2.9, est_premium: 1.1, land_share_py: 7.2, land_ppy_10k: 9400 },
    },
    {
      listing_id: 'nv-2210884127', zone_id: 'seoul-dongjak-sangdo21', kind: '다세대',
      price_100m: 4.8, exclusive_py: 6.1, floor: '2층', approval_year: 2013,
      jibun_masked: '상도동 24**',
      outlink: 'https://new.land.naver.com/houses?articleNo=2210884127',
      collected_at: COLLECTED_AT,
      locked_metrics: { cho_tu: 2.1, est_premium: 0.8, land_share_py: 3.9, land_ppy_10k: 12300 },
    },
    {
      listing_id: 'nv-2209771043', zone_id: 'seoul-dongjak-sangdo21', kind: '단독',
      price_100m: 21.0, exclusive_py: null, floor: null, approval_year: 1989,
      jibun_masked: '상도동 23**',
      outlink: 'https://new.land.naver.com/houses?articleNo=2209771043',
      collected_at: COLLECTED_AT,
      locked_metrics: { cho_tu: 9.4, est_premium: 2.6, land_share_py: 33.0, land_ppy_10k: 6400 },
    },
    {
      listing_id: 'nv-2212004556', zone_id: 'seoul-dongjak-sangdo21', kind: '연립',
      price_100m: 7.9, exclusive_py: 17.8, floor: '1층', approval_year: 1997,
      jibun_masked: '상도동 23**',
      outlink: 'https://new.land.naver.com/houses?articleNo=2212004556',
      collected_at: COLLECTED_AT,
      locked_metrics: { cho_tu: 3.3, est_premium: 1.4, land_share_py: 12.1, land_ppy_10k: 6500 },
    },
    {
      listing_id: 'nv-2212119870', zone_id: 'seoul-dongjak-sangdo21', kind: '다세대',
      price_100m: 5.6, exclusive_py: 9.7, floor: '4층', approval_year: 2011,
      jibun_masked: '상도동 24**',
      outlink: 'https://new.land.naver.com/houses?articleNo=2212119870',
      collected_at: COLLECTED_AT,
      locked_metrics: { cho_tu: 2.4, est_premium: 0.9, land_share_py: 5.8, land_ppy_10k: 9700 },
    },
  ],
};
