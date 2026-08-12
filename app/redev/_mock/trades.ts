/* ==========================================================================
   mock — 구역별 최근 12개월 실거래
   parcel_centroid 는 서버가 필지 중심으로 내려주는 좌표. 클라 지오코딩 금지.
   ========================================================================== */
import type { ZoneTrade } from '../_lib/types';

export const TRADES: Record<string, ZoneTrade[]> = {
  'seoul-dongjak-sangdo14': [
    { d: '26.07.28', t: '다세대', addr: '상도동 214-8 3층', approval_year: 2011, exclusive_py: 9.2,
      price_100m: 7.9, official_price_100m: 4.1, land_share_py: 5.8, land_ppy_10k: 13600,
      parcel_centroid: [37.49951, 126.94487], is_zone_estimated: false },
    { d: '26.07.11', t: '다세대', addr: '상도동 216-3 2층', approval_year: 2007, exclusive_py: 11.4,
      price_100m: 8.6, official_price_100m: 4.6, land_share_py: 6.9, land_ppy_10k: 12500,
      parcel_centroid: [37.49857, 126.94629], is_zone_estimated: false },
    { d: '26.04.03', t: '연립', addr: '상도동 221-1 1층', approval_year: 1998, exclusive_py: 14.1,
      price_100m: 9.2, official_price_100m: 5.0, land_share_py: 8.6, land_ppy_10k: 10700,
      parcel_centroid: [37.49796, 126.94425], is_zone_estimated: false },
  ],
  'seoul-dongjak-sangdo15': [
    { d: '26.08.02', t: '다세대', addr: '상도동 302-5 4층', approval_year: 2014, exclusive_py: 10.1,
      price_100m: 8.9, official_price_100m: 4.8, land_share_py: 6.2, land_ppy_10k: 14400,
      parcel_centroid: [37.49572, 126.94381], is_zone_estimated: false },
    { d: '26.07.03', t: '단독', addr: '상도동 298-2', approval_year: 1987, exclusive_py: null,
      price_100m: 27.5, official_price_100m: 15.2, land_share_py: 42.0, land_ppy_10k: 6500,
      parcel_centroid: [37.49417, 126.94285], is_zone_estimated: true },
  ],
  'seoul-dongjak-sangdo23': [
    { d: '26.07.25', t: '다세대', addr: '상도동 488-11 3층', approval_year: 2009, exclusive_py: 12.0,
      price_100m: 7.2, official_price_100m: 3.9, land_share_py: 7.4, land_ppy_10k: 9700,
      parcel_centroid: [37.49952, 126.95277], is_zone_estimated: false },
  ],
  'seoul-dongjak-sangdo24': [],
  'seoul-dongjak-sangdo21': [
    { d: '26.07.10', t: '다세대', addr: '상도동 238-4 5층', approval_year: 2016, exclusive_py: 16.2,
      price_100m: 9.55, official_price_100m: 5.1, land_share_py: 10.1, land_ppy_10k: 9500,
      parcel_centroid: [37.50186, 126.94435], is_zone_estimated: false },
    { d: '26.05.30', t: '다세대', addr: '상도동 242-9 2층', approval_year: 2013, exclusive_py: 5.3,
      price_100m: 3.5, official_price_100m: 1.9, land_share_py: 3.4, land_ppy_10k: 10200,
      parcel_centroid: [37.50098, 126.94512], is_zone_estimated: false },
    { d: '26.02.14', t: '연립', addr: '상도동 236-2 1층', approval_year: 1996, exclusive_py: 18.4,
      price_100m: 8.1, official_price_100m: 4.4, land_share_py: 12.7, land_ppy_10k: 6400,
      parcel_centroid: [37.50241, 126.94382], is_zone_estimated: false },
  ],
  'seoul-dongjak-sangdo15-1': [],
  'seoul-dongjak-sangdo22': [
    { d: '26.06.27', t: '다세대', addr: '상도동 521-6 3층', approval_year: 2010, exclusive_py: 10.4,
      price_100m: 5.7, official_price_100m: 3.1, land_share_py: 6.3, land_ppy_10k: 9000,
      parcel_centroid: [37.49528, 126.95055], is_zone_estimated: false },
  ],
  'seoul-dongjak-sangdo3': [
    { d: '26.06.17', t: '단독', addr: '상도동 356-3', approval_year: 1983, exclusive_py: null,
      price_100m: 13.9, official_price_100m: 7.8, land_share_py: 36.9, land_ppy_10k: 3800,
      parcel_centroid: [37.50419, 126.93966], is_zone_estimated: true },
  ],
  'seoul-dongjak-noryangjin7': [
    { d: '26.05.14', t: '다세대', addr: '노량진동 312-4 2층', approval_year: 2004, exclusive_py: 8.8,
      price_100m: 9.8, official_price_100m: 5.3, land_share_py: 5.1, land_ppy_10k: 19200,
      parcel_centroid: [37.50758, 126.94295], is_zone_estimated: false },
    { d: '26.01.22', t: '다세대', addr: '노량진동 308-1 4층', approval_year: 2001, exclusive_py: 11.6,
      price_100m: 11.4, official_price_100m: 6.2, land_share_py: 6.4, land_ppy_10k: 17800,
      parcel_centroid: [37.50691, 126.94374], is_zone_estimated: false },
  ],
  'seoul-dongjak-sindaebang-b': [],
};
