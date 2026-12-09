/* ==========================================================================
   오피스/건물 지도 — 규칙과 숫자 (기획서 3-1, 4-2, 4-3, 8-4)
   줌 값, 종류와 색 토큰의 연결, 계산 기본값은 이 파일 한 곳에만 둔다.
   ========================================================================== */

export type Kind = 'nls' | 'office' | 'mixed' | 'land' | 'other';
/** other: 근린생활·업무·상가주택이 아닌 비주거 건물 (숙박·판매·의료·교육 등). 2026-12-09 대표 지시로 핀을 찍는다 */
export const KINDS: Kind[] = ['nls', 'office', 'mixed', 'land', 'other'];

/** 종류 이름 (기획서 13-1): 약어와 풀네임을 여기 한 곳에 짝으로 둔다.
    핀 위 띠와 작은 핀만 약어, 필터·빠른 필터·범례·건물 행·건물 정보·핀 aria-label 은 풀네임. URL 의 kind 값은 그대로 */
export const KIND_NAMES: Record<Kind, { short: string; full: string }> = {
  nls: { short: '근생', full: '근린생활' },
  office: { short: '업무', full: '업무시설' },
  mixed: { short: '상주', full: '상가주택' },
  land: { short: '토지', full: '토지' },
  other: { short: '기타', full: '그 밖의 건물' },
};

/** 종류 → 색 계열 (기획서 8-4). 컴포넌트는 .o-pin.nls 같은 클래스로만 쓴다 */
export const KIND_COLOR: Record<Kind, 'emerald' | 'blue' | 'amber' | 'rose' | 'slate'> = {
  nls: 'emerald', office: 'blue', mixed: 'amber', land: 'rose', other: 'slate',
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
  noDealPins: 19,   // 실거래 없는 건물의 핀은 이 값부터 하나씩 보인다. 그 전(16~18)에는 회색 묶음 원에 개수로만 (2026-12-09 대표 지시)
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
  maxPins: 800,          // 화면의 핀 상한 (모든 건물을 핀이나 묶음 핀으로 보여준다, 기획서 8-4)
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
/** 거래 시기: 가장 최근 실거래가 N년 이내 (기획서 3-3, 지도 위 빠른 필터) */
export const PERIOD_OPTIONS = [1, 3, 5] as const;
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

/* ── 주변 상권·입지 (기획서 12장). 기준 숫자는 여기 한 곳에만 둔다 ── */
export const AREA_RULES = {
  /** 입지 유형 (12-7). 위에서부터 처음 맞는 것 */
  type: {
    office: { dayNightMin: 2.0, amAlightRatioMin: 2.0 },          // 업무지구
    station: { stationTopPctMax: 20, foodRetailShareMin: 0.6 },   // 역세권 상업지
    residential: { dayNightMax: 1.0, amAlightRatioMax: 1.0 },     // 주거 배후지
  },
  /** 금융 지점 조건 5개 (12-7) */
  finance: {
    workersTopPctMax: 20,      // 상권 직장인구가 서울 상권 중 상위 20%
    dayNightMin: 1.5,          // 주간·야간 비율 1.5 이상
    incomeTopPctMax: 30,       // 월평균 소득이 서울 상위 30%
    stationRadiusM: 500,       // 500m 안에 역이 있고
    stationTopPctMax: 30,      // 일평균 승하차가 서울 역 중 상위 30%
    securitiesMin: 2,          // 증권사 2곳 이상
    banksMin: 5,               // 또는 은행 5곳 이상
    bonusLineMin: 4,           // 4개 이상이면 한 줄을 더 붙인다
  },
  /** 생활인구 시간 구분 (12-4) */
  dayHours: [9, 10, 11, 12, 13, 14, 15, 16, 17, 18],
  nightHours: [19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5, 6, 7, 8],
  livingWeeks: 4,             // 생활인구는 최근 4주 (12-4 '최근 1개월')
  /** 유동인구 비교 (12-13): 서울 상업지 평균의 몇 배. 기본 기준 시각은 평일 14시 */
  pop: {
    daytype: 'wd' as const, hour: 14,
    levels: [0.5, 1, 2, 4],          // 5단계 경계 (배)
    nearbyTradeM: 1000, nearbyTradeN: 3,
    maxGridCells: 3000,              // 지도 한 번에 내려주는 격자 상한
    maxTrades: 600,                  // 지도 한 번에 내려주는 상권 상한 (넓은 상권부터)
    playMs: 1000,                    // 재생: 1초에 1시간
  },
  minStoresForSales: 3,        // 점포 수가 3개 미만인 업종은 점포당 매출을 보여주지 않는다
  mixTop: 5,
} as const;

/** 지하철역 마커 (기획서 8-4). 호선 고유 색은 office.css 의 --line-* 토큰 (2026-12-07 대표 요청으로 실제 노선 색에 맞춤) */
export interface StationMarker { name: string; lines: string[]; lat: number; lng: number }
const LINE_TOKENS: [RegExp, string][] = [
  [/^1호선|경부선|경인선|경원선|장항선/, '--line-1'], [/^2호선/, '--line-2'], [/^3호선|일산선/, '--line-3'],
  [/^4호선|안산선|과천선|진접선/, '--line-4'], [/^5호선/, '--line-5'], [/^6호선/, '--line-6'], [/^7호선/, '--line-7'],
  [/^8호선/, '--line-8'], [/^9호선/, '--line-9'], [/신분당/, '--line-sb'], [/경의|중앙선/, '--line-gj'], [/경춘선/, '--line-gc'],
  [/분당선|수인/, '--line-sbd'], [/공항철도/, '--line-arex'], [/우이신설/, '--line-ui'], [/신림선/, '--line-sl'],
  [/경강선/, '--line-gg'], [/서해선/, '--line-sh'], [/김포/, '--line-gimpo'], [/인천1/, '--line-ic1'], [/인천2/, '--line-ic2'],
  [/에버라인/, '--line-ever'], [/의정부/, '--line-u'],
];
/** 밝은 노선 색 위에는 흰 아이콘이 잘 안 보여서 검은 아이콘을 쓴다 */
const LIGHT_LINES = new Set(['--line-9', '--line-gj', '--line-sbd', '--line-ui', '--line-ic1', '--line-sh']);
/** 환승역은 숫자 호선을 먼저 본다 */
export function lineToken(lines: string[]): string {
  const sorted = [...lines].sort((a, b) => Number(!/^\d호선/.test(a)) - Number(!/^\d호선/.test(b)));
  for (const l of sorted) for (const [re, t] of LINE_TOKENS) if (re.test(l)) return t;
  return '--muted-foreground';
}
export const lineIconOnLight = (token: string) => LIGHT_LINES.has(token);

/** 주변 금융 지점 (기획서 12-6). 카카오 로컬 API */
export const FINANCE = {
  radiusM: 500,
  pageSize: 15, maxPages: 3,
  cacheMs: 10 * 60_000,        // 12-12 3번 기본값: 저장하지 않고 캐시 10분
  roundM: 50,                  // 같은 좌표로 보는 단위
  listTop: 10,
} as const;
