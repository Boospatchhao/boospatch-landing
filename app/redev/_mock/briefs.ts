/* ==========================================================================
   mock — 사업성 브리핑 3모드
   모드 분기는 서버 책임. 프론트는 mode 필드만 보고 렌더한다.
   A(성립성): 상도23 · 상도24 · 상도15-1 · 상도22 · 상도3동 · 신대방B
   B(시나리오): 상도14 · 상도15 · 상도21
   C(확정): 노량진7
   ========================================================================== */
import type { ZoneBrief } from '../_lib/types';

export const BRIEFS: Record<string, ZoneBrief> = {
  'seoul-dongjak-sangdo14': {
    mode: 'B', locked: true,
    basis: { end_value_84: 16.0, recent_land_ppy: 13600, appraisal_band: [3.2, 3.8], sample_count: 14 },
    scenarios: [
      { ratio: 95,  contribution_84: 3.6, safety_margin: 1.4 },
      { ratio: 100, contribution_84: 3.3, safety_margin: 1.8 },
      { ratio: 105, contribution_84: 2.9, safety_margin: 2.1 },
    ],
  },
  'seoul-dongjak-sangdo15': {
    mode: 'B', locked: true,
    basis: { end_value_84: 16.0, recent_land_ppy: 14400, appraisal_band: [3.4, 4.1], sample_count: 14 },
    scenarios: [
      { ratio: 95,  contribution_84: 3.9, safety_margin: 1.1 },
      { ratio: 100, contribution_84: 3.5, safety_margin: 1.5 },
      { ratio: 105, contribution_84: 3.1, safety_margin: 1.9 },
    ],
  },
  'seoul-dongjak-sangdo21': {
    mode: 'B', locked: true,
    basis: { end_value_84: 16.1, recent_land_ppy: 9500, appraisal_band: [2.6, 3.1], sample_count: 11 },
    scenarios: [
      { ratio: 95,  contribution_84: 4.1, safety_margin: 1.0 },
      { ratio: 100, contribution_84: 3.8, safety_margin: 1.3 },
      { ratio: 105, contribution_84: 3.4, safety_margin: 1.7 },
    ],
  },

  'seoul-dongjak-sangdo23': {
    mode: 'A', locked: true,
    basis: { end_value_84: null, recent_land_ppy: 9700, appraisal_band: null, sample_count: 9 },
    feasibility: { sale_potential_ratio: 1.4, new_villa_ratio: 9, ppy_percentile: 34, nearby_confirmed_gap_pct: -18 },
  },
  'seoul-dongjak-sangdo24': {
    mode: 'A', locked: true,
    basis: { end_value_84: null, recent_land_ppy: null, appraisal_band: null, sample_count: 6 },
    feasibility: { sale_potential_ratio: null, new_villa_ratio: 14, ppy_percentile: 61, nearby_confirmed_gap_pct: -42 },
  },
  'seoul-dongjak-sangdo15-1': {
    mode: 'A', locked: true,
    basis: { end_value_84: null, recent_land_ppy: null, appraisal_band: null, sample_count: 5 },
    feasibility: { sale_potential_ratio: null, new_villa_ratio: 22, ppy_percentile: 55, nearby_confirmed_gap_pct: -38 },
  },
  'seoul-dongjak-sangdo22': {
    mode: 'A', locked: true,
    basis: { end_value_84: null, recent_land_ppy: 9000, appraisal_band: null, sample_count: 8 },
    feasibility: { sale_potential_ratio: 1.2, new_villa_ratio: 11, ppy_percentile: 41, nearby_confirmed_gap_pct: -24 },
  },
  'seoul-dongjak-sangdo3': {
    mode: 'A', locked: true,
    basis: { end_value_84: null, recent_land_ppy: 3800, appraisal_band: null, sample_count: 4 },
    feasibility: { sale_potential_ratio: 2.4, new_villa_ratio: 6, ppy_percentile: 48, nearby_confirmed_gap_pct: -51 },
  },
  'seoul-dongjak-sindaebang-b': {
    mode: 'A', locked: true,
    basis: { end_value_84: null, recent_land_ppy: null, appraisal_band: null, sample_count: 3 },
    feasibility: { sale_potential_ratio: null, new_villa_ratio: 0, ppy_percentile: null, nearby_confirmed_gap_pct: null },
  },

  'seoul-dongjak-noryangjin7': {
    mode: 'C', locked: true,
    basis: { end_value_84: 15.4, recent_land_ppy: 19200, appraisal_band: [4.2, 4.2], sample_count: 0 },
    confirmed: { contribution_84: 3.1, safety_margin: 2.4, transfer_restricted: true, avg_years_to_movein: 5.2 },
  },
};
