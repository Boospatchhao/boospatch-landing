/* ==========================================================================
   재개발·재건축 — 상수 단일 출처
   기획서 v1.3 §2. 이 파일 밖에서 팔레트·트랙·카피를 하드코딩하지 않는다.
   ========================================================================== */

/* ── 2-1. 사업유형 팔레트 ────────────────────────────────────────────── */
export const BIZ_TYPE = {
  sintong:     { label: '신통기획', color: '#D93843' },
  jaegaebal:   { label: '재개발',   color: '#D93843' },  // 신통과 동일 계열, 라벨로 구분
  jaegeonchuk: { label: '재건축',   color: '#3B6FD4' },
  moa:         { label: '모아타운', color: '#2F9E5B' },
  jijutaek:    { label: '지역주택', color: '#E8963A' },
  yeoksegwon:  { label: '역세권',   color: '#A96A00' },
  garojutaek:  { label: '가로주택', color: '#7A5FD0' },
} as const;

export type BizType = keyof typeof BIZ_TYPE;

/** 카드·패널 뱃지에 쓰는 축약 라벨 (시안) */
export const BIZ_TYPE_SHORT: Record<BizType, string> = {
  sintong: '신통', jaegaebal: '재개발', jaegeonchuk: '재건축',
  moa: '모아', jijutaek: '지주택', yeoksegwon: '역세권', garojutaek: '가로',
};

/** 사업유형 필터 메뉴의 라벨 ↔ BIZ_TYPE 키 매핑 (시안 필터 메뉴 기준) */
export const FILTER_LABEL_TO_TYPE: Record<string, BizType> = {
  '재개발': 'jaegaebal',
  '신통기획': 'sintong',
  '재건축(아파트)': 'jaegeonchuk',
  '지역주택조합': 'jijutaek',
  '역세권활성화': 'yeoksegwon',
  '모아타운': 'moa',
  '가로주택': 'garojutaek',
};

/** 사업유형 필터 메뉴 구성 (시안 그대로 — 색상 포함) */
export const TYPE_FILTER_GROUPS = [
  { name: '민간주도', items: [
    { label: '재개발', c: '#B85C50' },
    { label: '신통기획', c: '#D93843' },
    { label: '민간도심복합', c: '#C05299' },
    { label: '재건축(단독주택)', c: '#5A8FA8' },
    { label: '재건축(아파트)', c: '#3B6FD4' },
    { label: '지역주택조합', c: '#E8963A' },
  ] },
  { name: '공공주도', items: [
    { label: '공공재개발', c: '#0E8C7A' },
    { label: '도심공공복합', c: '#4D8FCC' },
    { label: '역세권활성화', c: '#A96A00' },
    { label: '장기전세(역세권시프트)', c: '#6E7A8A' },
  ] },
  { name: '소규모', items: [
    { label: '모아타운', c: '#2F9E5B' },
    { label: '가로주택', c: '#7A5FD0' },
    { label: '소규모재건축', c: '#45A29E' },
  ] },
  { name: '기타', items: [
    { label: '가상구역', c: '#7E8186' },
  ] },
] as const;

/* ── 2-2. 진행단계 트랙 (실사 확정 스펙 — 임의 변경 금지) ──────────────── */
export const STAGE_TRACK = {
  sintong:     ['대상지선정','기획완료','정비구역지정','추진위승인','조합설립','사업시행인가','관리처분','착공'],
  jaegaebal:   ['정비구역지정','추진위승인','조합설립인가','사업시행인가','관리처분인가','착공'],
  jaegeonchuk: ['정비구역지정','조합설립인가','사업시행인가','관리처분인가','착공'],
  moa:         ['대상지선정','관리계획수립','관리계획고시','조합설립인가','사업시행인가','착공'],
  jijutaek:    ['추진위승인','조합원모집신고','조합창립총회','구역지정','조합설립인가','사업계획승인','착공'],
  yeoksegwon:  ['대상지선정','위원회심의','정비구역지정','사업계획승인','착공'],
  garojutaek:  ['조합설립인가','통합심의','사업시행인가','착공'],
} as const;

// '미상' — 도형(고시된 구역계)은 있으나 공개 단계 자료가 없는 구역.
//          역세권활성화·미등록 지역주택조합이 여기 해당한다. 지어내지 않고 비운다.
export const OFF_TRACK_STATUS = ['사전검토','연번부여','추진준비','사전기획',
  '시공사선정','사업시행자지정','통합심의','이주·철거','준공','미상'] as const;

/* ── 2-3. 고정 카피 (문구 1자도 변경 금지) ─────────────────────────────── */
export const COPY = {
  briefDisclaimer: '본 자료는 공공데이터 기반 추정치이며 감정평가 및 투자 자문이 아닙니다. 수치는 가정에 따른 범위로 제공되며 실제 결과와 다를 수 있습니다.',
  listingDisclaimer: '매물 정보의 원 출처는 네이버부동산이며, 부스패치는 매물을 중개·게재하지 않습니다. 분석 지표는 공공데이터 기반 추정치입니다.',
  noTrades: '최근 12개월 구역 내 실거래가 없습니다. 새 거래가 신고되면 알림으로 알려드립니다.',
  noListings: '이 구역에 수집된 매물이 없습니다. 새 매물이 확인되면 알림으로 알려드립니다.',
  noZoneMatch: '정비구역에 속하지 않는 물건입니다.',
  addrNotFound: '건축물대장에서 확인되지 않는 주소입니다. 지번 주소로 다시 검색해 보세요.',
  estBoundary: '경계 추정',
  aiBasis: (n: number) => `주변 확정구역 감정 사례 ${n}건 AI 분석 기준`,

  /* 아래는 위 고지문과 같은 성격의 고정 문구 — 컴포넌트에 흩뿌리지 않는다 */
  analyzerDisclaimer: '본 자료는 공공데이터 기반 추정치이며 감정평가 및 투자 자문이 아닙니다. 수치는 가정에 따른 범위로 제공되며 실제 결과와 다를 수 있습니다. 부스패치는 매물을 중개·게재하지 않습니다.',
  briefModeANote: '초기 구역은 분담금·수익 추정을 제공하지 않습니다. 구역 성립 관련 팩트 지표만 제공합니다.',
  briefBandNote: '밴드는 위 3개 비례율 가정의 범위로 산출됩니다.',
  briefConfidence: (n: number) => `밴드 폭 ±${n}% · 사업시행인가 후 좁아집니다`,
  transferRestricted: '조합원 지위양도 제한 구간 — 매수 전 승계 가능 여부 확인 필요',
  moveinAvg: (y: number) => `관리처분→입주 서울 평균 ${y}년 (완료 구역 기준)`,
  rightsBaseDate: (d: string) => `권리산정기준일 ${d}`,
  listingSortLocked: '멤버십 가입 시 이용할 수 있는 정렬입니다.',
  listingStale: (h: number) => `매물 정보는 ${h}시간 전 기준입니다`,
  quotaLeft: (n: number) => `이번 달 ${n}회 남음`,
  quotaExhausted: '무제한 분석은 멤버십에서',
  noResults: '조건에 맞는 구역이 없습니다.\n필터를 조정해 보세요.',
  mapLoading: '지도를 불러오고 있습니다',
  valuationBasis: (asOf: string) => `인근 실거래 기반 추정 · 기준 ${asOf}`,
  valuationSample: (n: number) => `표본 ${n}건`,
  valuationAssumption: (v: { radius_km: number; max_age: number; months: number; member_sale_ratio: number }) =>
    `반경 ${v.radius_km}km 내 준공 ${v.max_age}년 이내 단지의 최근 ${v.months}개월 실거래 평단가 중앙값 기준 · `
    + `조합원분양가는 인근 신축 시세의 ${Math.round(v.member_sale_ratio * 100)}% 로 가정`,
  valuationInsufficient: '표본이 부족해 산출하지 않았습니다.',
  landSharePending: '대지지분 확인 중',
  regLandPermit: '토지거래허가구역',
  regSpeculation: '투기과열지구',
  /** 겹침 판정이 근사라 '일부 포함' 을 배제하지 않는다 */
  regLandPermitNote: '이 구역을 대상으로 한 지정입니다. 구역의 전부 또는 일부가 포함되며, 계약 전 관할 구청에서 필지 단위로 확인하세요.',
  /** 서울 전역에 깔린 지정 — 구역의 특성이 아니라 어디나 해당하는 배경 조건이다 */
  regLandPermitDistrict: '자치구 전역 지정에 포함됩니다. 이 구역만의 지정은 아닙니다.',
  regSpeculationNote: '재건축 조합원 지위 양도와 대출 한도에 제한이 있을 수 있습니다.',
  regSource: '근거 확인',
  regNone: '확인된 규제지역 지정이 없습니다.',
  tradeMore: (n: number) => `실거래 ${n}건 더보기`,
  tradeLess: '접기',
  landShareRegistryNote: '전유면적 비율 기준 산정',
  estBoundaryWarn: '구역 경계가 고시 전 추정이라 소속이 달라질 수 있습니다.',
  landTradeNote: '토지 거래는 지번이 공개되지 않아 구역 매핑이 근사이며, 대지평당가 집계에서는 제외한 참고 행입니다.',
  landShareBasis: '건축물대장 표제부 대지면적을 전유면적 비율로 배분한 값입니다(집합건물법 제12조 기준).',
  basisEndValue: (v: { radius_km: number; max_age: number; months: number }, n: number) =>
    `반경 ${v.radius_km}km 내 준공 ${v.max_age}년 이내 단지의 최근 ${v.months}개월 실거래 평단가 중앙값 · 표본 ${n}건`,
  basisLandPpy: (n: number) => `구역 내 실거래의 대지평당가 중앙값 · 표본 ${n}건`,
  basisAppraisal: (n: number) => `구역 내 최근 12개월 실거래 금액의 하위 25%~상위 25% 구간 · 표본 ${n}건`,
  mapKeyMissing: '지도 키가 설정되지 않았습니다. NEXT_PUBLIC_NAVER_MAP_CLIENT_ID 를 등록해 주세요.',
  mapLoadFailed: '지도를 불러오지 못했습니다. 네이버 클라우드 플랫폼에 이 도메인이 등록되어 있는지 확인해 주세요.',
} as const;

/** 매물 분석기 지표 4행 — 라벨과 산출 근거(접기) 문구 */
export const ANALYZER_METRICS = [
  { key: 'cho_tu', label: '초기투자금',
    basis: (_n: number) => '호가에서 물건 유형별 대출 한도 가정 범위를 차감한 값입니다.' },
  { key: 'est_premium', label: '추정P',
    basis: (n: number) => `${COPY.aiBasis(n)}의 범위입니다.` },
  { key: 'contribution_band', label: '추정 분담금 (84 기준)',
    basis: (_n: number) => '비례율 95% / 100% / 105% 가정에 따른 범위입니다.' },
  { key: 'safety_margin', label: '안전마진',
    basis: (_n: number) => '인근 신축 84 실거래와 총 취득가 밴드의 차이입니다.' },
] as const;

/* ── 브리핑 모드 라벨 ──────────────────────────────────────────────────── */
export const BRIEF_MODE_LABEL = { A: '성립성 브리핑', B: '시나리오 브리핑', C: '관리처분 기준 브리핑' } as const;

/* ── 정렬 / 필터 옵션 (팩트 기준 라벨만) ──────────────────────────────── */
export const ZONE_SORTS = [
  { k: 'price',  label: '대지평당가 낮은순' },
  { k: 'recent', label: '최근 거래순' },
  { k: 'stage',  label: '진행단계순' },
] as const;

export const STAGE_FILTERS = ['전체 단계', '초기', '구역지정 이후', '관리처분 이후'] as const;

/** 실거래 표 기본 노출 건수 — 나머지는 '더보기' */
export const TRADE_PAGE = 7;

export const LISTING_KINDS = ['전체', '다세대', '단독', '연립'] as const;

export const LISTING_SORTS = [
  { k: 'price',  label: '가격 낮은순',     lock: false },
  { k: 'invest', label: '초투 낮은순',     lock: true  },
  { k: 'estP',   label: '추정P 낮은순',    lock: true  },
  { k: 'share',  label: '대지지분 넓은순', lock: true  },
] as const;

export const ALERT_ROWS = [
  { key: 'deal',  label: '신규 실거래 신고' },
  { key: 'py',    label: '대지평당가 변동' },
  { key: 'stage', label: '진행단계 변경' },
] as const;

/* ── 지도 상수 ─────────────────────────────────────────────────────────── */
/** 네이버 zoom 은 클수록 확대. 도트는 고배율, 아파트 배지는 중배율부터, 칩은 항상. */
export const MAP = {
  center: { lat: 37.5, lng: 126.9445 },
  zoom: 16,
  dotMinZoom: 16,      // zoom >= 16 에서만 실거래 도트
  aptBadgeMinZoom: 15, // zoom >= 15 에서 아파트 가격 배지
  idleDebounceMs: 400,
  fillOpacity: 0.16,
  fillOpacityHover: 0.28,
  strokeWeight: 2,
} as const;

/* ── 사업성 산출 가정 (전부 추정 — 화면의 산출 근거에 그대로 노출한다) ── */
export const VALUATION = {
  /** 인근 신축 탐색 반경 */
  radiusKm: 1.5,
  /** 준공 N년 이내를 '신축' 으로 본다 */
  maxAgeYears: 10,
  /** 엔드밸류 산출에 쓰는 최근 개월 수 */
  endValueMonths: 6,
  /** 엔드밸류 최소 표본 — 미만이면 산출하지 않고 잠금 유지 */
  minSample: 5,
  /** 감정 밴드 최소 표본 */
  minAppraisalSample: 3,
  /** 전용 84㎡ 상당 공급면적(평) */
  supplyPy84: 34,
  /** 조합원분양가 / 인근 신축 시세 가정 */
  memberSaleRatio: 0.85,
  /** 비례율 가정 */
  ratios: [95, 100, 105] as const,
} as const;

/* ── 건축물대장 조회 가드레일 ────────────────────────────────────────── */
export const BLDRGST = {
  /** PNU 캐시 유지 기간 — 대장은 변동이 느리다 */
  cacheDays: 30,
  /** 외부 호출 최소 간격 (초당 2회) */
  minIntervalMs: 500,
  maxRows: 100,
} as const;

/** 무료 분석기 월 쿼터 */
export const ANALYZER_FREE_QUOTA = 3;
