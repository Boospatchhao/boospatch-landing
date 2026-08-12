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
  /**
   * 평당 공사비(만원/평) — 수기. 조합 총회자료·시공사 계약 공시에만 나오고
   * 공개 API 가 없어 scripts/redev/construction_cost_manual.json 으로 받는다.
   */
  construction_cost_py: number | null;
}

/** 규제 한 건 — 적용 여부와 근거를 함께 들고 다닌다. 근거 없이 규제를 말하지 않는다. */
export interface RegulationFlag {
  applies: boolean;
  /** 고시일 'YY.MM.DD' — 도형 갱신일에서 온다 */
  as_of: string | null;
  /** 근거 안내 페이지 */
  source_url: string | null;
  /**
   * 지정 범위. 'zone' = 이 구역만 콕 집은 지정, 'district' = 자치구 전역 지정.
   * 서울은 전역 지정이 깔려 있어 이걸 안 가르면 모든 구역이 '해당' 이 되어
   * 아무것도 구분하지 못한다.
   */
  scope?: 'zone' | 'district' | null;
}

export interface ZoneRegulations {
  /** 토지거래계약 허가구역 — UPIS 현행 도형과 구역이 겹치는지로 판정 */
  land_permit: RegulationFlag;
  /**
   * 투기과열지구 — 국토부가 시군구 단위로 지정하고 공간 도형이 없다.
   * scripts/redev/regulation_manual.json 의 자치구 목록에서 온다.
   */
  speculation_zone: RegulationFlag;
}

export interface Zone {
  zone_id: string;
  name: string;
  biz_type: BizType;
  boundary_kind: BoundaryKind;
  /** 수집 전 구역은 없을 수 있다 — 화면은 없으면 블록을 숨긴다 */
  regulations?: ZoneRegulations;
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
    /**
     * 전용평당가(만원/평) — 거래금액 / 전용면적.
     * 대지평당가는 대지지분이 큰 저층 물건을 싸 보이게 만들어 구역끼리 비교가 안 된다.
     * 전용 기준이라야 '같은 크기 집을 얼마에 사는가' 로 견줄 수 있다.
     */
    exclusive_ppy_10k: number | null;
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
  /**
   * 대지 공시가액(억) = 개별공시지가 × 그 물건이 가진 땅의 면적.
   * 공동주택 공시가격이 아니다 — 그건 토지+건물 통합가격이고 공개 API 가 없다.
   * 연립·다세대는 대지권면적, 단독은 대지면적, 토지는 필지면적을 쓴다.
   */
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
  /** 구역 미매칭 시 인근 구역 링크 — 전용평당가를 실어 그 자리에서 견줄 수 있게 한다 */
  nearby_zones: {
    zone_id: string; name: string; biz_type: BizType;
    /** 만원/평 */
    exclusive_ppy_10k: number | null;
  }[];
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
