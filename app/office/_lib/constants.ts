/* ==========================================================================
   오피스/건물 지도 — 규칙과 숫자 (기획서 3-1, 4-2, 4-3, 8-4)
   줌 값, 종류와 색 토큰의 연결, 계산 기본값은 이 파일 한 곳에만 둔다.
   ========================================================================== */

export type Kind = 'nls' | 'office' | 'mixed' | 'land';
export const KINDS: Kind[] = ['nls', 'office', 'mixed', 'land'];

/** 종류 → 색 계열 (기획서 8-4). 컴포넌트는 .o-pin.nls 같은 클래스로만 쓴다 */
export const KIND_COLOR: Record<Kind, 'emerald' | 'blue' | 'amber' | 'rose'> = {
  nls: 'emerald', office: 'blue', mixed: 'amber', land: 'rose',
};
/** 지도 SDK 의 폴리곤은 CSS 변수를 못 읽는다. 토큰 이름을 주고 런타임에 값을 읽어 온다 */
export const POLYGON_TOKENS = (k: Kind) => ({
  fill: `--${KIND_COLOR[k]}-200`,
  selectedStroke: `--${KIND_COLOR[k]}-600`,
});

/** 네이버 지도 줌 기준 (기획서 3-1: 구 = 서울 전체, 동 = 동 2~3개, 필지 = 블록 단위) */
export const ZOOM = {
  guMax: 12,        // 이 값 이하면 구 단계
  dongMax: 15,      // 이 값 이하면 동 단계, 넘으면 필지 단계
  guToDong: 14,     // 구 말풍선을 눌렀을 때
  dongToParcel: 17, // 동 말풍선, 검색 결과, 건물 선택
  min: 9,
  max: 20,
} as const;
export type Level = 'gu' | 'dong' | 'parcel';
export const levelOf = (zoom: number): Level => (zoom <= ZOOM.guMax ? 'gu' : zoom <= ZOOM.dongMax ? 'dong' : 'parcel');

/** 첫 진입 위치: 강남역 일대 필지 단계 */
export const HOME = { lat: 37.4995, lng: 127.0308, zoom: ZOOM.dongToParcel } as const;
export const SEOUL_CENTER = { lat: 37.5665, lng: 126.978, zoom: 11 } as const;

export const MAP = {
  idleDebounceMs: 300,   // 이동이 멈추고 300ms 뒤 조회
  maxPins: 300,          // 화면의 핀 상한
  listPage: 20,
  cacheSize: 40,         // 같은 범위 응답 캐시 개수
} as const;

/** 1평 = 3.3058㎡ */
export const M2_PER_PY = 3.3058;

/** 수익률 계산 기본값 (기획서 4-3) */
export const YIELD_DEFAULT = { ltvPct: 60, ratePct: 4.5, depositMonths: 10, ltvMaxPct: 80 } as const;

/** 임대료 판정 (기획서 4-3) */
export const RENT = { nearbyRadiusM: 500, staleMonths: 6 } as const;

/** 필터 범위 (기획서 3-3) */
export const FILTER_RANGE = {
  price: { min: 0, max: 500, step: 5 },   // 억. 최댓값이면 '이상'
  land: { min: 0, max: 500, step: 10 },   // 평
} as const;
export const AGE_OPTIONS = [10, 20, 30] as const;
export const ZONING_OPTIONS = [
  { key: 'gc', label: '일반상업', match: '일반상업지역' },
  { key: 'nc', label: '근린상업', match: '근린상업지역' },
  { key: 'sr', label: '준주거', match: '준주거지역' },
  { key: 'r3', label: '3종일반주거', match: '제3종일반주거지역' },
  { key: 'r2', label: '2종일반주거', match: '제2종일반주거지역' },
] as const;

/** 서울특별시 도시계획 조례 제54조 (용도지역 안에서의 건폐율, %) */
export const BCR_LIMIT: Record<string, number> = {
  제1종전용주거지역: 50, 제2종전용주거지역: 40,
  제1종일반주거지역: 60, 제2종일반주거지역: 60, 제3종일반주거지역: 50, 준주거지역: 60,
  중심상업지역: 60, 일반상업지역: 60, 근린상업지역: 60, 유통상업지역: 60,
  전용공업지역: 60, 일반공업지역: 60, 준공업지역: 60,
  보전녹지지역: 20, 생산녹지지역: 20, 자연녹지지역: 20,
};

/** 서울 25개 구 (필터 칩 순서는 캔버스 C-4) */
export const SEOUL_GU: { code: string; name: string }[] = [
  ['11680', '강남구'], ['11650', '서초구'], ['11710', '송파구'], ['11440', '마포구'], ['11170', '용산구'],
  ['11200', '성동구'], ['11110', '종로구'], ['11140', '중구'], ['11560', '영등포구'], ['11215', '광진구'],
  ['11740', '강동구'], ['11590', '동작구'], ['11620', '관악구'], ['11410', '서대문구'], ['11380', '은평구'],
  ['11500', '강서구'], ['11470', '양천구'], ['11530', '구로구'], ['11545', '금천구'], ['11230', '동대문구'],
  ['11260', '중랑구'], ['11290', '성북구'], ['11305', '강북구'], ['11320', '도봉구'], ['11350', '노원구'],
].map(([code, name]) => ({ code, name }));

/** 제보·요청 제한 (기획서 7-2) */
export const LIMITS = { postPerMinute: 5 } as const;
