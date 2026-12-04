/* API 응답 타입 (기획서 7-2). 금액은 원 단위 정수, 면적은 ㎡. 없는 값은 0 이 아니라 null */
import type { Kind } from './constants.ts';

export type FloorBand = 'B' | '1' | '2' | '3+';
export type RentBasis = 'contract' | 'asking' | 'nearby';

export interface AreaItem {
  code: string; level: 'gu' | 'dong'; name: string; lat: number; lng: number;
  landPpy: number | null; dealN: number; rent1fPpy: number | null; surveyN: number;
}
export interface AreaSummary {
  outOfService: boolean;
  code: string | null; name: string | null; level: 'seoul' | 'dong' | null;
  baseDate: string | null; delayed: boolean;
  landPpy: number | null; dealN: number;
  rent1fPpy: number | null; surveyN: number;
  vacancy: number | null; vacancyQuarter: string | null;
}
export interface Pin {
  id: number; lat: number; lng: number; kind: Kind;
  amount: number; ppy: number | null; ym: number; hasRent: boolean;
  polygon: [number, number][] | null;
}
export interface PinsResponse { outOfService: boolean; pins: Pin[]; truncated: boolean }
export interface ListRow {
  id: number; jibun: string; kind: Kind; lat: number; lng: number;
  landArea: number | null; totalArea: number | null; builtYear: number | null;
  amount: number; ym: number; photoUrl: string | null;
}
export interface ListResponse { outOfService: boolean; rows: ListRow[]; nextCursor: string | null }
export interface SearchItem { label: string; sub: string | null; lat: number; lng: number; buildingId: number | null; type: 'building' | 'address' | 'place' }

export interface RentRow {
  band: FloorBand; rentPpy: number; lo: number | null; hi: number | null;
  basis: RentBasis; stale: boolean; own: boolean; sampleN: number;
}
export interface RentBlock {
  state: 'own' | 'nearby' | 'none';
  rows: RentRow[];
  ownContractBands: number;
  nearbyContractN: number; nearbyAskingN: number;
  lastSurveyDate: string | null; lastSurveyMethod: string | null;
  monthlyIncome: number | null;       // 건물 전체 임대 수입 (공실 반영 뒤)
  vacancy: number | null; vacancyApplied: boolean;
  bases: RentBasis[];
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
  lastDeal: DealRow | null;
  estimate: Estimate | null;
  rent: RentBlock;
  deals: DealRow[];
  comps: Comp[];
  info: BuildingInfo;
  tenants: Tenant[];
  baseDate: string | null;            // 집계 기준일
  registerDate: string | null;        // 건축물대장 조회일
  surveyRequested: number;            // 이 동의 조사 요청 수
}
