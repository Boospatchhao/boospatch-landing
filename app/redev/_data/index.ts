/* ==========================================================================
   실데이터 로더 — zones.json 이 비어 있으면 mock 으로 폴백
   생성: python scripts/redev/ingest_seoul_zones.py
   ========================================================================== */
import rawZones from './zones.json';
import rawTrades from './trades.json';
import rawCostPy from '../../../scripts/redev/construction_cost_manual.json';
import { ZONES as MOCK_ZONES } from '../_mock/zones';
import { BRIEFS as MOCK_BRIEFS } from '../_mock/briefs';
import { TRADES as MOCK_TRADES } from '../_mock/trades';
import { STAGE_TRACK } from '../_lib/constants';
import { computeValuation, type Valuation } from './valuation';
import type { Zone, ZoneBrief, ZoneTrade } from '../_lib/types';

const ingested = rawZones as unknown as (Zone & { _source?: unknown })[];
const isReal = Array.isArray(ingested) && ingested.length > 0;

/** 수집 스크립트의 추적 필드는 서비스 응답에 싣지 않는다 */
const REAL_ZONES: Zone[] = isReal
  ? ingested.map((z) => {
      const { _source, ...rest } = z;
      void _source;
      return rest as Zone;
    })
  : [];

export const ZONE_SOURCE: 'real' | 'mock' = isReal ? 'real' : 'mock';

/** 단계 전환 소요기간은 클라이언트도 읽으므로 잎 모듈에 있다 */
export { STAGE_DURATIONS, todayYYMMDD } from './durations';

/** 평당 공사비 수기값 — '_' 로 시작하는 키는 파일 안 주석이라 뺀다 */
const COST_PY: Record<string, number> = Object.fromEntries(
  Object.entries(rawCostPy as Record<string, unknown>)
    .filter(([k, v]) => !k.startsWith('_') && typeof v === 'number'),
) as Record<string, number>;

/** list_meta(최근 실거래·대지평당가)는 trades.json 에서 파생한다 — 수집 시점에 따라 달라지므로 런타임 계산 */
let enriched: Zone[] | null = null;

export function getZones(): Zone[] {
  if (!isReal) return MOCK_ZONES;
  if (enriched) return enriched;
  enriched = REAL_ZONES.map((z) => {
    const ts = getTrades(z.zone_id);
    const latest = ts[0] ?? null;   // 수집 스크립트가 계약일 내림차순으로 정렬해 둔다
    return {
      ...z,
      summary: { ...z.summary, construction_cost_py: COST_PY[z.zone_id] ?? null },
      list_meta: {
        ...z.list_meta,
        last_trade_price_100m: latest?.price_100m ?? null,
        last_trade_date: latest?.d ?? null,
        land_ppy_10k: recentLandPpy(ts),
        exclusive_ppy_10k: recentExclusivePpy(ts),
      },
    };
  });
  return enriched;
}

export function getZone(zoneId: string): Zone | undefined {
  return getZones().find((z) => z.zone_id === zoneId);
}

const REAL_TRADES = rawTrades as unknown as Record<string, ZoneTrade[]>;

/** 실거래는 python scripts/redev/ingest_trades.py 가 채운다. 비어 있으면 COPY.noTrades 렌더 */
export function getTrades(zoneId: string): ZoneTrade[] {
  if (isReal) return REAL_TRADES[zoneId] ?? [];
  return MOCK_TRADES[zoneId] ?? [];
}

/**
 * 브리핑 모드 분기는 서버 책임 (기획서 §3).
 * 실데이터에서는 진행단계로 모드만 확정하고, 금액 근거는 실거래 파이프라인이
 * 붙기 전까지 null 로 둔다. 프론트는 '—' 로 렌더하고 고지문은 그대로 노출된다.
 */
export function getBrief(zone: Zone): ZoneBrief | null {
  if (!isReal) return MOCK_BRIEFS[zone.zone_id] ?? null;

  const track = STAGE_TRACK[zone.biz_type] as readonly string[];
  const label = zone.progress.current_status.label;
  const idx = track.indexOf(label);
  const mgmtIdx = track.findIndex((s) => s.includes('관리처분'));
  const desigIdx = track.findIndex((s) => s.includes('구역지정') || s.includes('관리계획고시'));

  let mode: ZoneBrief['mode'] = 'A';
  if (mgmtIdx >= 0 && idx >= mgmtIdx) mode = 'C';
  else if (idx >= 0 && desigIdx >= 0 && idx > desigIdx) mode = 'B';

  const trades = getTrades(zone.zone_id);
  const v = getValuation(zone);
  const basis = {
    end_value_84: v.end_value_84,
    recent_land_ppy: v.recent_land_ppy,
    appraisal_band: v.appraisal_band,
    sample_count: v.sample.appraisal,
  };
  const valuation_meta = { as_of: v.as_of, sample: v.sample, assumptions: v.assumptions };

  if (mode === 'A') {
    return {
      mode, locked: true, basis, valuation_meta,
      feasibility: {
        sale_potential_ratio: null,
        new_villa_ratio: newVillaRatio(trades),   // 5년 내 신축 비율 (실측 산출)
        ppy_percentile: null,
        nearby_confirmed_gap_pct: null,
      },
    };
  }
  if (mode === 'B') {
    // 근거(엔드밸류·감정 밴드)가 모두 있을 때만 시나리오가 채워진다
    return { mode, locked: true, basis, valuation_meta, scenarios: v.scenarios };
  }
  // 모드 C 도 관리처분 실제 값을 공개 소스에서 얻을 수 없어 추정으로 채운다.
  // '확정' 표현을 쓰지 않는 이유 — 값의 성격이 추정이다.
  const mid = v.scenarios.find((s) => s.ratio === 100) ?? null;
  return {
    mode, locked: true, basis, valuation_meta,
    confirmed: {
      contribution_84: mid?.contribution_84 ?? 0,
      safety_margin: mid?.safety_margin ?? 0,
      transfer_restricted: true,
      avg_years_to_movein: 0,
    },
  };
}

/** 구역 단위 산출 결과 캐시 — 한 요청에서 brief·valuation 이 함께 쓴다 */
const valuationCache = new Map<string, Valuation>();

export function getValuation(zone: Zone): Valuation {
  const hit = valuationCache.get(zone.zone_id);
  if (hit) return hit;
  const v = computeValuation(zone, getTrades(zone.zone_id));
  valuationCache.set(zone.zone_id, v);
  return v;
}

/**
 * 구역 최근 실거래 대지평당가 — 최근 6건 중앙값(만원/평)
 * 토지 거래는 지번 미공개로 구역 매핑이 근사이고 나대지라 단가 성격이 달라 집계에서 제외한다.
 * (표에는 '참고' 행으로 남는다)
 */
function recentLandPpy(trades: ZoneTrade[]): number | null {
  const vals = trades
    .filter((t) => t.land_ppy_10k !== null && !t.is_zone_estimated && t.t !== '토지')
    .slice(0, 6)
    .map((t) => t.land_ppy_10k as number)
    .sort((a, b) => a - b);
  if (!vals.length) return null;
  const mid = Math.floor(vals.length / 2);
  return vals.length % 2 ? vals[mid] : Math.round((vals[mid - 1] + vals[mid]) / 2);
}

/**
 * 구역 최근 실거래 전용평당가 — 최근 6건 중앙값(만원/평)
 * 토지는 전용면적이라는 게 없고, 구역 매핑도 근사라 뺀다.
 * 아파트는 정비 대상 물건과 성격이 달라(이미 신축이거나 재건축 본체) 섞으면 단가가 튄다.
 */
function recentExclusivePpy(trades: ZoneTrade[]): number | null {
  const vals = trades
    .filter((t) => t.exclusive_py !== null && (t.exclusive_py as number) > 0
      && !t.is_zone_estimated && t.t !== '토지' && t.t !== '아파트')
    .slice(0, 6)
    .map((t) => (t.price_100m * 10000) / (t.exclusive_py as number))   // 억 → 만원 → 만원/평
    .sort((a, b) => a - b);
  if (!vals.length) return null;
  const mid = Math.floor(vals.length / 2);
  const v = vals.length % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
  return Math.round(v);
}

/** 최근 5년 내 사용승인 물건이 거래에서 차지하는 비율(%) */
function newVillaRatio(trades: ZoneTrade[]): number | null {
  const withYear = trades.filter((t) => t.approval_year !== null);
  if (withYear.length < 3) return null;
  const cutoff = new Date().getFullYear() - 5;
  const n = withYear.filter((t) => (t.approval_year as number) >= cutoff).length;
  return Math.round((n / withYear.length) * 100);
}
