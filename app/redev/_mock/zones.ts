/* ==========================================================================
   mock — 구역 10곳 (프로토타입 ZONES 를 Zone 스키마 v1.3 으로 이관)
   서울 동작구 상도·노량진 일원. 경계는 근사값.
   ========================================================================== */
import type { Zone, PolygonGeoJSON } from '../_lib/types';

/** [lat, lng] 링 → GeoJSON Polygon([lng, lat]) */
function ring(pts: [number, number][]): PolygonGeoJSON {
  const coords = pts.map(([lat, lng]) => [lng, lat]);
  coords.push(coords[0]);
  return { type: 'Polygon', coordinates: [coords] };
}

export const ZONES: Zone[] = [
  {
    zone_id: 'seoul-dongjak-sangdo14',
    name: '신통 상도14',
    biz_type: 'sintong',
    boundary_kind: 'official',
    geom_geojson: ring([
      [37.5002, 126.9438], [37.5008, 126.9455], [37.5001, 126.9472], [37.4988, 126.9478],
      [37.4975, 126.9469], [37.4972, 126.9450], [37.4981, 126.9436], [37.4993, 126.9432],
    ]),
    centroid: [37.4990, 126.9454],
    progress: {
      completed: [
        { stage: '대상지선정', date: '21.12.28' },
        { stage: '기획완료', date: '23.05.11' },
        { stage: '정비구역지정', date: '24.08.01' },
        { stage: '추진위승인', date: '24.11.22' },
        { stage: '조합설립', date: '25.03.14' },
        { stage: '사업시행인가', date: '25.11.20' },
      ],
      current_status: { label: '사업시행인가', date: '25.11.20' },
    },
    summary: { area_m2: 41000, owners: 412, supply: 1240, general_sale: null, rights_base_date: null , construction_cost_py: null},
    list_meta: { last_trade_price_100m: 7.9, last_trade_date: '26.07.28', land_ppy_10k: 13600, listing_count: 0, exclusive_ppy_10k: null },
  },
  {
    zone_id: 'seoul-dongjak-sangdo15',
    name: '신통 상도15',
    biz_type: 'sintong',
    boundary_kind: 'official',
    geom_geojson: ring([
      [37.4968, 126.9412], [37.4972, 126.9438], [37.4964, 126.9458], [37.4948, 126.9466],
      [37.4933, 126.9455], [37.4928, 126.9432], [37.4938, 126.9412], [37.4954, 126.9404],
    ]),
    centroid: [37.4951, 126.9435],
    progress: {
      completed: [
        { stage: '대상지선정', date: '21.12.28' },
        { stage: '기획완료', date: '23.02.09' },
        { stage: '정비구역지정', date: '24.05.16' },
        { stage: '추진위승인', date: '24.09.03' },
        { stage: '조합설립', date: '25.04.25' },
        { stage: '사업시행인가', date: '26.01.30' },
      ],
      // 트랙 밖 상태 — 다이아몬드 보조 마커 테스트 케이스
      current_status: { label: '시공사선정', date: '26.03.14' },
    },
    summary: { area_m2: 68000, owners: 688, supply: 1980, general_sale: null, rights_base_date: null , construction_cost_py: null},
    list_meta: { last_trade_price_100m: 8.9, last_trade_date: '26.08.02', land_ppy_10k: 14400, listing_count: 0, exclusive_ppy_10k: null },
  },
  {
    zone_id: 'seoul-dongjak-sangdo23',
    name: '신통 상도23',
    biz_type: 'sintong',
    boundary_kind: 'official',
    geom_geojson: ring([
      [37.5006, 126.9502], [37.5012, 126.9522], [37.5004, 126.9541], [37.4988, 126.9546],
      [37.4976, 126.9534], [37.4977, 126.9512], [37.4990, 126.9500],
    ]),
    centroid: [37.4993, 126.9522],
    progress: {
      completed: [{ stage: '대상지선정', date: '26.01.09' }],
      current_status: { label: '대상지선정', date: '26.01.09' },
    },
    summary: { area_m2: 52000, owners: 540, supply: null, general_sale: null, rights_base_date: '26.01.09' , construction_cost_py: null},
    list_meta: { last_trade_price_100m: 7.2, last_trade_date: '26.07.25', land_ppy_10k: 9700, listing_count: 0, exclusive_ppy_10k: null },
  },
  {
    zone_id: 'seoul-dongjak-sangdo24',
    name: '신통 (가)상도24',
    biz_type: 'sintong',
    boundary_kind: 'estimated',
    geom_geojson: ring([
      [37.4944, 126.9384], [37.4950, 126.9402], [37.4941, 126.9418], [37.4926, 126.9421],
      [37.4916, 126.9407], [37.4920, 126.9388], [37.4932, 126.9380],
    ]),
    centroid: [37.4933, 126.9426],
    progress: {
      completed: [],
      // 트랙 진입 전 상태 — 첫 노드 왼쪽 보조 마커 테스트 케이스
      current_status: { label: '연번부여', date: '26.05.02' },
    },
    summary: { area_m2: 34000, owners: null, supply: null, general_sale: null, rights_base_date: null , construction_cost_py: null},
    list_meta: { last_trade_price_100m: null, last_trade_date: null, land_ppy_10k: null, listing_count: 0, exclusive_ppy_10k: null },
  },
  {
    zone_id: 'seoul-dongjak-sangdo21',
    name: '모아 상도21',
    biz_type: 'moa',
    boundary_kind: 'official',
    geom_geojson: ring([
      [37.5022, 126.9428], [37.5027, 126.9444], [37.5019, 126.9457], [37.5006, 126.9459],
      [37.4999, 126.9446], [37.5004, 126.9430], [37.5013, 126.9424],
    ]),
    centroid: [37.5013, 126.9441],
    progress: {
      completed: [
        { stage: '대상지선정', date: '22.06.21' },
        { stage: '관리계획수립', date: '24.10.10' },
        { stage: '관리계획고시', date: '25.06.19' },
      ],
      current_status: { label: '관리계획고시', date: '25.06.19' },
    },
    summary: { area_m2: 69000, owners: 754, supply: 1498, general_sale: null, rights_base_date: '23.09.27' , construction_cost_py: null},
    list_meta: { last_trade_price_100m: 9.55, last_trade_date: '26.07.10', land_ppy_10k: 9500, listing_count: 5, exclusive_ppy_10k: null },
  },
  {
    zone_id: 'seoul-dongjak-sangdo15-1',
    name: '모아 (가)상도15-1',
    biz_type: 'moa',
    boundary_kind: 'estimated',
    geom_geojson: ring([
      [37.4986, 126.9408], [37.4991, 126.9422], [37.4984, 126.9433],
      [37.4972, 126.9432], [37.4967, 126.9419], [37.4974, 126.9406],
    ]),
    centroid: [37.4979, 126.9420],
    progress: {
      completed: [],
      current_status: { label: '추진준비', date: null },
    },
    summary: { area_m2: 18000, owners: null, supply: null, general_sale: null, rights_base_date: null , construction_cost_py: null},
    list_meta: { last_trade_price_100m: null, last_trade_date: null, land_ppy_10k: null, listing_count: 0, exclusive_ppy_10k: null },
  },
  {
    zone_id: 'seoul-dongjak-sangdo22',
    name: '모아 상도22',
    biz_type: 'moa',
    boundary_kind: 'official',
    geom_geojson: ring([
      [37.4962, 126.9488], [37.4967, 126.9506], [37.4958, 126.9520], [37.4943, 126.9521],
      [37.4935, 126.9506], [37.4941, 126.9490], [37.4952, 126.9483],
    ]),
    centroid: [37.4951, 126.9502],
    progress: {
      completed: [{ stage: '대상지선정', date: '25.12.19' }],
      current_status: { label: '대상지선정', date: '25.12.19' },
    },
    summary: { area_m2: 31000, owners: 344, supply: null, general_sale: null, rights_base_date: '25.12.19' , construction_cost_py: null},
    list_meta: { last_trade_price_100m: 5.7, last_trade_date: '26.06.27', land_ppy_10k: 9000, listing_count: 0, exclusive_ppy_10k: null },
  },
  {
    zone_id: 'seoul-dongjak-sangdo3',
    name: '지주택 상도3동',
    biz_type: 'jijutaek',
    boundary_kind: 'official',
    geom_geojson: ring([
      [37.5049, 126.9382], [37.5054, 126.9398], [37.5046, 126.9411],
      [37.5033, 126.9411], [37.5027, 126.9397], [37.5034, 126.9383],
    ]),
    centroid: [37.5041, 126.9397],
    progress: {
      completed: [
        { stage: '추진위승인', date: '18.01.30' },
        { stage: '조합원모집신고', date: '18.04.23' },
        { stage: '조합창립총회', date: '19.12.05' },
        { stage: '구역지정', date: '25.08.14' },
      ],
      current_status: { label: '구역지정', date: '25.08.14' },
    },
    summary: { area_m2: 25000, owners: 230, supply: 551, general_sale: null, rights_base_date: null , construction_cost_py: null},
    list_meta: { last_trade_price_100m: 13.9, last_trade_date: '26.06.17', land_ppy_10k: 3800, listing_count: 0, exclusive_ppy_10k: null },
  },
  {
    zone_id: 'seoul-dongjak-noryangjin7',
    name: '재개발 노량진7',
    biz_type: 'jaegaebal',
    boundary_kind: 'official',
    geom_geojson: ring([
      [37.5082, 126.9414], [37.5088, 126.9430], [37.5081, 126.9444],
      [37.5067, 126.9445], [37.5060, 126.9431], [37.5067, 126.9415],
    ]),
    centroid: [37.5074, 126.9430],
    progress: {
      completed: [
        { stage: '정비구역지정', date: '10.04.15' },
        { stage: '추진위승인', date: '11.09.02' },
        { stage: '조합설립인가', date: '14.05.27' },
        { stage: '사업시행인가', date: '22.11.10' },
        { stage: '관리처분인가', date: '25.09.18' },
      ],
      current_status: { label: '관리처분인가', date: '25.09.18' },
    },
    summary: { area_m2: 34000, owners: 412, supply: 576, general_sale: null, rights_base_date: null , construction_cost_py: null},
    list_meta: { last_trade_price_100m: 9.8, last_trade_date: '26.05.14', land_ppy_10k: 19200, listing_count: 0, exclusive_ppy_10k: null },
  },
  {
    zone_id: 'seoul-dongjak-sindaebang-b',
    name: '역세권 신대방삼거리역B',
    biz_type: 'yeoksegwon',
    boundary_kind: 'estimated',
    geom_geojson: ring([
      [37.5010, 126.9366], [37.5015, 126.9380], [37.5008, 126.9392],
      [37.4996, 126.9391], [37.4991, 126.9377], [37.4999, 126.9365],
    ]),
    centroid: [37.5003, 126.9379],
    progress: {
      completed: [
        { stage: '대상지선정', date: '23.10.06' },
        { stage: '위원회심의', date: '24.12.26' },
      ],
      current_status: { label: '위원회심의', date: '24.12.26' },
    },
    summary: { area_m2: 5000, owners: 5, supply: null, general_sale: null, rights_base_date: null , construction_cost_py: null},
    list_meta: { last_trade_price_100m: null, last_trade_date: null, land_ppy_10k: null, listing_count: 0, exclusive_ppy_10k: null },
  },
];

/** 인근 아파트 가격 배지 (중배율부터 노출) */
export const APT_BADGES = [
  { name: '상도푸르지오클라베뉴', ty: '84', price: '16.1억', lat: 37.4986, lng: 126.9490 },
  { name: '상도쌍용예가', ty: '84', price: '12.0억', lat: 37.5024, lng: 126.9366 },
  { name: '노량진삼성쉐르빌', ty: '84', price: '14.3억', lat: 37.5096, lng: 126.9452 },
];
