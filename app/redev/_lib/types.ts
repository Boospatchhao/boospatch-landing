/* ==========================================================================
   재개발·재건축 — 데이터 계약 (기획서 v1.3 §3)
   ========================================================================== */
import type { BizType } from './constants';

export type BoundaryKind = 'official' | 'estimated';

export interface PolygonGeoJSON {
  type: 'Polygon';
  /** [ [ [lng, lat], ... ] ] — GeoJSON 규약(경도 우선). 서버 단순화 전제, 클라 단순화 금지 */
  coordinates: number[][][];
}

export interface StageDone { stage: string; date: string | null }

export interface ZoneProgress {
  /** STAGE_TRACK 노드 중 달성분 */
  completed: StageDone[];
  /** 트랙 노드 or OFF_TRACK_STATUS */
  current_status: { label: string; date: string | null };
}

export interface ZoneSummary {
  area_m2: number | null;
  owners: number | null;
  supply: number | null;
  general_sale: string | null;
  rights_base_date: string | null;
}

export interface Zone {
  zone_id: string;
  name: string;
  biz_type: BizType;
  boundary_kind: BoundaryKind;
  geom_geojson: PolygonGeoJSON;
  /** [lat, lng] 라벨 칩 고정 좌표 */
  centroid: [number, number];
  progress: ZoneProgress;
  summary: ZoneSummary;
  /** 리스트 카드용 요약 (서버 집계) */
  list_meta: {
    last_trade_price_100m: number | null;
    last_trade_date: string | null;
    land_ppy_10k: number | null;
    listing_count: number;
  };
}

export interface ZoneTrade {
  d: string;
  t: '다세대' | '단독' | '연립' | '토지' | '아파트';
  addr: string;
  approval_year: number | null;
  exclusive_py: number | null;
  /** 억 단위 */
  price_100m: number;
  official_price_100m: number | null;
  land_share_py: number | null;
  /** 만원/평 */
  land_ppy_10k: number | null;
  parcel_centroid: [number, number];
  /** 단독 근사 매칭 → true면 "구역 내 추정" 라벨 */
  is_zone_estimated: boolean;
}

export type BriefMode = 'A' | 'B' | 'C';

export interface ZoneBrief {
  mode: BriefMode;
  locked: boolean;
  basis: {
    end_value_84: number | null;
    recent_land_ppy: number | null;
    appraisal_band: [number, number] | null;
    sample_count: number;
  };
  /** 모드 A (성립성): 초기 구역 */
  feasibility?: {
    sale_potential_ratio: number | null;
    new_villa_ratio: number | null;
    ppy_percentile: number | null;
    nearby_confirmed_gap_pct: number | null;
  };
  /** 모드 B (시나리오): 중기 — 비례율 95/100/105 */
  scenarios?: { ratio: number; contribution_84: number; safety_margin: number }[];
  /**
   * 산출 메타 — 모든 금액이 추정임을 화면에 표기하기 위한 근거.
   * 기준월·표본 수·가정을 함께 내려보낸다.
   */
  valuation_meta?: {
    as_of: string | null;
    sample: { end_value: number; appraisal: number; trades: number };
    assumptions: { radius_km: number; max_age: number; months: number; member_sale_ratio: number };
  };
  /** 모드 C (관리처분 기준 추정) */
  confirmed?: {
    contribution_84: number;
    safety_margin: number;
    transfer_restricted: boolean;
    avg_years_to_movein: number;
  };
}

export type ListingKind = '다세대' | '단독' | '연립';

export interface ZoneListing {
  listing_id: string;
  zone_id: string;
  kind: ListingKind;
  price_100m: number;
  exclusive_py: number | null;
  floor: string | null;
  approval_year: number | null;
  /** '상도동 24**' */
  jibun_masked: string;
  /** 네이버부동산 원문 URL — 유일한 외부 액션 */
  outlink: string;
  collected_at: string;
  locked_metrics: {
    cho_tu: number | null;
    est_premium: number | null;
    land_share_py: number | null;
    land_ppy_10k: number | null;
  };
}

export interface ZoneListingsResponse {
  items: ZoneListing[];
  collected_at: string;
}

export interface AnalyzeRequest {
  address: string;
  asking_price_100m: number;
  ho?: string;
  /** 유저가 원문 링크를 입력한 경우에만 결과에 보조 버튼 노출 */
  outlink?: string;
}

export interface AnalyzeResult {
  matched: {
    jibun: string;
    kind: string;
    approval_year: number;
    exclusive_py: number;
    /** 대지권 근거가 없으면 null — 추정으로 메꾸지 않는다 */
    land_share_py: number | null;
    /**
     * 대지지분을 어느 근거로 냈는지
     *  trade    이 물건의 실거래 대지권면적(landAr)
     *  verified 같은 건물 타 호수 실거래로 검증된 대장 배분
     *  registry 대장 배분 단독 (전유면적 비율 기준)
     */
    land_share_basis: 'trade' | 'verified' | 'registry' | null;
    ho_options: string[];
  } | null;
  zone: {
    zone_id: string;
    name: string;
    biz_type: BizType;
    current_status: string;
    brief_mode: BriefMode;
    /** 고시 전 추정 경계면 소속이 달라질 수 있다 */
    boundary_kind: BoundaryKind;
  } | null;
  /** 구역 미매칭 시 인근 구역 링크 */
  nearby_zones: { zone_id: string; name: string; biz_type: BizType }[];
  metrics: {
    cho_tu: [number, number];
    est_premium: [number, number];
    contribution_band: [number, number] | null;
    safety_margin: [number, number] | null;
  } | null;
  basis_sample_count: number;
  /** 무료 월 3회 */
  quota: { used: number; limit: number; is_member: boolean };
}
