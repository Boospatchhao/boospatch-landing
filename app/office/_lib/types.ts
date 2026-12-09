/* API 응답 타입 (기획서 7-2). 금액은 원 단위 정수, 면적은 ㎡. 없는 값은 0 이 아니라 null */
import type { Kind } from './constants.ts';

export type FloorBand = 'B' | '1' | '2' | '3+';
/** 근거 5종 (기획서 13-6): 실계약 → 호가 → 주변 평균 → 공공 통계. '6개월 지남'은 stale 로 따로 */
export type RentBasis = 'contract' | 'asking' | 'nearby' | 'public';

export interface AreaItem {
  code: string; level: 'gu' | 'dong'; name: string; lat: number; lng: number;
  landPpy: number | null; dealN: number; rent1fPpy: number | null; surveyN: number;
  rent1fPublic: boolean;              // rent1fPpy 가 현장조사가 아니라 공공 통계 값 (13-6)
}
export interface AreaSummary {
  outOfService: boolean;
  code: string | null; name: string | null; level: 'seoul' | 'dong' | null;
  baseDate: string | null; delayed: boolean;
  landPpy: number | null; dealN: number;
  rent1fPpy: number | null; surveyN: number; rent1fPublic: boolean;
  rent1fDong?: DongPublicRent | null;   // 서울 전체 요약: 현장조사가 없을 때 공공 통계 상권 전체의 평균 (보조 글자 크기로 보여준다)
  vacancy: number | null; vacancyQuarter: string | null;
}
export interface Pin {
  id: number; jibun: string; lat: number; lng: number; kind: Kind;
  /** 실거래가 없는 건물(대장 기준 핀)은 amount, ym 이 null 이다. 가격을 보여주지 않는다 */
  amount: number | null; ppy: number | null; ym: number | null; hasRent: boolean;
  polygon: [number, number][] | null;
}
/** total: 지도 범위 안에서 조건에 맞는 건물 수 ('지금 지도에 79개 건물') */
/** 실거래 없는 건물을 화면 칸마다 모은 묶음 (가까운 확대 단계 전에는 핀 대신 이것만 내려준다) */
export interface PinGroup { lat: number; lng: number; n: number }
export interface PinsResponse { outOfService: boolean; pins: Pin[]; truncated: boolean; total: number; surveyInView: boolean; groups?: PinGroup[] }
export interface ListRow {
  id: number; jibun: string; kind: Kind; lat: number; lng: number;
  landArea: number | null; totalArea: number | null; builtYear: number | null;
  amount: number | null; ym: number | null; photoUrl: string | null;
}
export interface ListResponse { outOfService: boolean; rows: ListRow[]; nextCursor: string | null }
export interface SearchItem { label: string; sub: string | null; lat: number; lng: number; buildingId: number | null; type: 'building' | 'address' | 'place' }

export interface RentRow {
  band: FloorBand; rentPpy: number; lo: number | null; hi: number | null;
  basis: RentBasis; stale: boolean; own: boolean; sampleN: number;
}
export interface RentBlock {
  state: 'own' | 'nearby' | 'public' | 'none';
  rows: RentRow[];
  ownContractBands: number;
  nearbyContractN: number; nearbyAskingN: number;
  lastSurveyDate: string | null; lastSurveyMethod: string | null;
  monthlyIncome: number | null;       // 건물 전체 임대 수입 (공실 반영 뒤)
  vacancy: number | null; vacancyApplied: boolean;
  bases: RentBasis[];
  publicSource: { region: string; quarter: string; distM?: number } | null;   // 공공 통계 값을 쓴 상권과 분기
}
export interface DealRow {
  ym: number; date: string; amount: number; landPpy: number | null;
  kind: string | null; cancelled: boolean; share: boolean;
}
export interface Estimate {
  value: number; low: number; high: number; landPart: number; bldPart: number;
  baseDate: string; errorRate: number; sampleN: number;
}
export interface Comp { id: number; jibun: string; distanceM: number; landPpy: number; ym: number }
export interface BuildingInfo {
  landArea: number | null; totalArea: number | null; zoning: string | null; mainUse: string | null;
  floorsUp: number | null; floorsDown: number | null; approvedDate: string | null;
  bcr: number | null; bcrLimit: number | null; far: number | null; farLimit: number | null;
  parking: number | null; elevators: number | null;
  roadClass: 'main' | 'back' | null; roadSide: string | null; violation: boolean | null;
}
export interface Tenant { floor: string; category: string | null; name: string | null }
export interface BuildingDetail {
  id: number; pnu: string; kind: Kind;
  jibunAddr: string; jibun: string; dongCode: string; dongName: string;
  roadAddr: string | null; name: string | null;
  lat: number; lng: number; polygon: [number, number][] | null;
  photoUrl: string | null; photoDate: string | null;
  photoThumbUrl?: string | null;                  // 정사각 160 (모바일 반 높이 시트)
  photoSource?: 'field' | 'map_service' | null;  // 관리자가 올린 사진의 출처 구분 (13-2)
  photoSourceNote?: string | null;
  lastDeal: DealRow | null;
  estimate: Estimate | null;
  rent: RentBlock;
  rentDong?: DongPublicRent | null;   // 임대료 자료가 없는 건물(상권에서 1km 밖): 가장 가까운 상권의 공공 통계 1층 값 (보조 글자 크기로 보여준다)
  deals: DealRow[];
  comps: Comp[];
  info: BuildingInfo;
  tenants: Tenant[];
  baseDate: string | null;            // 집계 기준일
  registerDate: string | null;        // 건축물대장 조회일
  surveyRequested: number;            // 이 동의 조사 요청 수
}

/* ── 주변 상권 (기획서 12-9). 모든 숫자에 단위, 기준 시점, 출처가 붙는다 ── */
import type { Conclusion } from './area.ts';
import type { Branch, BranchKind } from './finance.ts';

export interface TradeBlock {
  code: string; name: string; kind: string | null;
  basis: 'in' | 'near'; distM: number | null;          // 속한 상권 / 가까운 상권(300m 이내)
  quarter: string;                                     // '20262'
  salesMonthly: number | null; salesYoy: number | null; salesTopPct: number | null;
  stores: number; openRate: number | null; closeRate: number | null;
  changeName: string | null;
  mix: { name: string; share: number }[];              // 상위 5개 + 그 외
  rows: { name: string; stores: number; perStore: number | null }[];
  foodRetailShare: number | null;
  peakSlot: { label: string; share: number } | null;   // 매출이 가장 몰리는 시간대
  weekdayShare: number | null;
  ages: { label: string; share: number } | null;
  workers: number | null; workersTopPct: number | null; workersQuarter: string | null;
}
export interface LivingBlock {
  scope: 'grid' | 'dong';                              // 250m 격자 9칸(약 750m) / 행정동 전체
  period: string | null;                               // '20261103~20261203'
  days: { wd: number; we: number };
  weekday: number[]; weekend: number[] | null;         // 시간대별 평균 인구 (0~23시)
  peakHour: number; peakPop: number;
  dayNight: number | null; weekdayWeekend: number | null;
  ages: { label: string; share: number } | null;
  compare: LivingCompare | null;                       // 서울 상업지 평균 대비 (12-13). 격자 자료가 없으면 null
}
/** 유동인구 비교 (기획서 12-13). 모두 같은 넓이(9칸) 기준, 시각별 24개 */
export type Hours = number[];
export interface LivingCompare {
  seoul: { wd: Hours; we: Hours };                                   // 서울 상업지 평균
  seoulQ: { wd: number[][]; we: number[][] };                        // 시각별 분위값 101개 (백분위 계산)
  gu: { name: string; wd: Hours; we: Hours } | null;                 // 구 상업지 평균
  dong: { name: string; wd: Hours; we: Hours } | null;               // 행정동 평균
  nearby: { name: string; distM: number; wd: (number | null)[]; we: (number | null)[]; wdMult: (number | null)[]; weMult: (number | null)[] }[];
  // ↑ 반경 1km 상권 3곳: 지도와 같은 상권 값 (1ha당 인구, 서울 상업지 평균 대비 배수)
  seoulPerHa: { wd: Hours; we: Hours };       // 서울 상업지 평균 1ha당 (지도와 같은 기준)
}
/** 지도 유동인구 격자 (필지 단계, 상권 안 250m 격자만). 격자 1칸 값과 서울 상업지 1칸 평균·분위값 */
export interface PopulationGrid {
  daytype: 'wd' | 'we';
  period: string | null;
  seoul: Hours; seoulQ: number[][];
  cells: { id: string; poly: [number, number][]; pop: Hours; otherDayMean: number | null }[];
  truncated: boolean;
}
/** 지도 유동인구 상권 (동·필지 단계, 캔버스 C-21). 상권 1ha당 인구와 서울 상업지 평균 대비 배수, 서울 상권 중 상위 % */
export interface TradeLiving {
  code: string; name: string; kind: string | null;
  poly: [number, number][][];                 // 간소화한 바깥 고리들 [lng, lat]
  label: [number, number];                    // 라벨 위치 [lat, lng]
  perHa: (number | null)[]; mult: (number | null)[]; top: (number | null)[];   // 0~23시
  dayMean: number | null; otherDayMean: number | null;   // 낮(9~18시) 평균 1ha당, 다른 요일 구분의 같은 값
  buildings: number;                          // 이 상권 안 실거래 건물 수
}
export interface PopulationTrades {
  daytype: 'wd' | 'we'; period: string | null;
  seoulPerHa: Hours;                          // 서울 상업지 평균 1ha당 (시각별)
  trades: TradeLiving[]; truncated: boolean;
}
export interface StationBlock {
  name: string; lines: string[]; distM: number; within: boolean;
  dailyAvg: number | null; topPct: number | null;
  amRide: number | null; amAlight: number | null; amRatio: number | null;   // 출근 시간 하차 ÷ 승차
  pmRatio: number | null;                                                   // 퇴근 시간 승차 ÷ 하차
  weekdayWeekend: number | null;
  yoy: number | null; series: { ym: string; avg: number }[];
}
export interface AreaBlock {
  builtAt: string | null;
  pending?: boolean;   // 요약 표에 아직 없는 건물 (다음 수집 때 들어간다). 화면은 "다음 업데이트 때 반영돼요"를 보여준다
  conclusion: Conclusion;
  trade: TradeBlock | null;
  living: LivingBlock | null;
  subway: { period: string | null; hourlyYm: string | null; stations: StationBlock[] };
  finance: { available: boolean; securities: number | null; banks: number | null; savings?: number | null; coops?: number | null };
}
export interface FinanceResponse {
  available: boolean;                  // 카카오 키가 없거나 호출이 실패하면 false
  radiusM: number; fetchedAt: string | null;
  securities: number; banks: number;
  nearestSecuritiesM: number | null; nearestBankM: number | null;
  counts: Record<BranchKind, number>;            // 은행, 증권사, 저축은행, 상호금융 (13-5)
  nearest: Record<BranchKind, number | null>;
  brands: { brand: string; kind: BranchKind; count: number }[];
  branches: Branch[];
}

/** 공공 통계(한국부동산원 임대동향, 상권 단위) 1층 임대료로 채운 값.
 *  scope 'seoul': 서울 상권 n곳의 평균. scope 'near': 건물에서 가장 가까운 상권(region)의 값, distM 은 상권 중심까지 거리 */
export interface DongPublicRent { ppy: number; quarter: string | null; scope: 'seoul' | 'near'; region?: string; distM?: number; n?: number }
