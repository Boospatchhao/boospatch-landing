/* ==========================================================================
   사업성 산출 — 자사 실거래 DB 기반 (서버 전용)
   프론트에서 직접 조회하지 않는다. /api/redev/valuation 또는 brief 라우트를 거친다.

   산출물은 전부 **추정치**다. 확정·보장 표현을 쓰지 않는다.
   근거·가정·표본 수·기준월을 응답에 함께 실어 화면에 노출한다.
   DB 접근이 실패하면 전부 null 로 폴백한다 (연동 실패가 페이지를 깨지 않는다).
   ========================================================================== */
import { join } from 'node:path';
import { VALUATION } from '../_lib/constants';
import type { Zone, ZoneTrade } from '../_lib/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
let _db: any | null = null;
let _dbFailed = false;

function db(): any | null {
  if (_db) return _db;
  if (_dbFailed) return null;
  try {
    // 런타임에만 로드 — 네이티브 모듈이 없거나 버전이 어긋나도 페이지가 죽지 않게 한다
    const Database = require('better-sqlite3');
    _db = new Database(join(process.cwd(), 'data', 'danji', 'danji.db'), {
      readonly: true, fileMustExist: true,
    });
    _db.pragma('cache_size = -32000');
    return _db;
  } catch {
    _dbFailed = true;
    return null;
  }
}

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function quantile(xs: number[], q: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export interface Valuation {
  /** 인근 신축 84 추정 시세 (억) */
  end_value_84: number | null;
  /** 추정 감정평가 밴드 (억) */
  appraisal_band: [number, number] | null;
  /** 구역 최근 실거래 대지평당 (만원/평) */
  recent_land_ppy: number | null;
  /** 구역 최근 실거래 중앙값 = 추정 매입가 (억) */
  acquisition_100m: number | null;
  scenarios: { ratio: number; contribution_84: number; safety_margin: number }[];
  sample: { end_value: number; appraisal: number; trades: number };
  /** 실거래 기준월 'YYYY.MM' */
  as_of: string | null;
  assumptions: { radius_km: number; max_age: number; months: number; member_sale_ratio: number };
}

const EMPTY: Valuation = {
  end_value_84: null, appraisal_band: null, recent_land_ppy: null, acquisition_100m: null,
  scenarios: [], sample: { end_value: 0, appraisal: 0, trades: 0 }, as_of: null,
  assumptions: {
    radius_km: VALUATION.radiusKm, max_age: VALUATION.maxAgeYears,
    months: VALUATION.endValueMonths, member_sale_ratio: VALUATION.memberSaleRatio,
  },
};

/**
 * 인근 신축 84 추정 시세 — 구역 반경 내 준공 N년 이내 단지의
 * 최근 M개월 평단가 중앙값 × 84㎡ 상당 공급면적.
 * 표본이 기준 미만이면 산출하지 않는다(잠금 유지).
 */
function endValue(lat: number, lng: number): { value: number | null; n: number; asOf: string | null } {
  const d = db();
  if (!d) return { value: null, n: 0, asOf: null };
  try {
    const dLat = VALUATION.radiusKm / 111;
    const dLng = VALUATION.radiusKm / (111 * Math.cos((lat * Math.PI) / 180));
    const minYear = new Date().getFullYear() - VALUATION.maxAgeYears;

    const latest = d.prepare('SELECT MAX(yyyy_mm) m FROM monthly_prices').get()?.m as string | undefined;
    if (!latest) return { value: null, n: 0, asOf: null };
    const [ly, lm] = latest.split('-').map(Number);
    const fromIdx = ly * 12 + lm - VALUATION.endValueMonths;
    const from = `${Math.floor(fromIdx / 12)}-${String((fromIdx % 12) + 1).padStart(2, '0')}`;

    const rows = d.prepare(`
      SELECT m.avg_price AS price, m.supply_pyeong AS py
      FROM danji dj
      JOIN monthly_prices m ON m.danji_id = dj.id AND m.supply_pyeong = dj.supply_pyeong
      WHERE dj.latitude BETWEEN ? AND ? AND dj.longitude BETWEEN ? AND ?
        AND dj.approve_year >= ?
        AND m.yyyy_mm >= ?
        AND m.avg_price > 0 AND m.supply_pyeong > 0
    `).all(lat - dLat, lat + dLat, lng - dLng, lng + dLng, minYear, from) as
      { price: number; py: number }[];

    if (rows.length < VALUATION.minSample) {
      return { value: null, n: rows.length, asOf: latest.replace('-', '.') };
    }
    const ppy = median(rows.map((r) => r.price / r.py));   // 만원/평(공급)
    if (ppy === null) return { value: null, n: rows.length, asOf: latest.replace('-', '.') };
    return {
      value: r1((ppy * VALUATION.supplyPy84) / 10000),      // 만원 → 억
      n: rows.length,
      asOf: latest.replace('-', '.'),
    };
  } catch {
    return { value: null, n: 0, asOf: null };
  }
}

/**
 * 추정 감정평가 밴드 — 구역 내 실거래 금액의 하위 25%~상위 25% 구간.
 *
 * 물건별 (대지평당가 × 그 물건의 대지지분) = 그 물건의 거래금액이므로 거래금액 분위수를 그대로 쓴다.
 * 평당가 분위수에 '다른 물건의' 대지지분 중앙값을 곱하면 소형 고평당가와 대형 대지지분이
 * 교차 곱해져 과대 산출된다(한남4·5구역에서 분담금이 음수로 뒤집히는 것을 실측으로 확인).
 * 마스킹 근사 매칭 건은 제외한다.
 */
function appraisalBand(trades: ZoneTrade[]): { band: [number, number] | null; n: number } {
  // 토지(나대지)는 종전자산 성격이 달라 감정 밴드 표본에서 제외한다
  const solid = trades.filter(
    (t) => !t.is_zone_estimated && t.land_share_py !== null && t.t !== '토지',
  );
  if (solid.length < VALUATION.minAppraisalSample) return { band: null, n: solid.length };

  const prices = solid.map((t) => t.price_100m);
  const q1 = quantile(prices, 0.25);
  const q3 = quantile(prices, 0.75);
  if (q1 === null || q3 === null) return { band: null, n: solid.length };

  return { band: [r1(q1), r1(q3)], n: solid.length };
}

export function computeValuation(zone: Zone, trades: ZoneTrade[]): Valuation {
  const [lat, lng] = zone.centroid;
  const ev = endValue(lat, lng);
  const ab = appraisalBand(trades);

  const solid = trades.filter((t) => !t.is_zone_estimated && t.t !== '토지');
  const recentPpy = median(
    solid.filter((t) => t.land_ppy_10k !== null).slice(0, 6).map((t) => t.land_ppy_10k as number),
  );
  const acquisition = median(solid.slice(0, 6).map((t) => t.price_100m));

  const base: Valuation = {
    ...EMPTY,
    end_value_84: ev.value,
    appraisal_band: ab.band,
    recent_land_ppy: recentPpy === null ? null : Math.round(recentPpy),
    acquisition_100m: acquisition === null ? null : r1(acquisition),
    sample: { end_value: ev.n, appraisal: ab.n, trades: trades.length },
    as_of: ev.asOf,
  };

  // 두 근거가 모두 있어야 시나리오를 만든다. 하나라도 없으면 표는 비운다.
  if (ev.value === null || !ab.band || acquisition === null) return base;

  const memberPrice = ev.value * VALUATION.memberSaleRatio;   // 조합원분양가(84) 추정
  const appraisalMid = (ab.band[0] + ab.band[1]) / 2;

  const scenarios = VALUATION.ratios.map((ratio) => {
    const contribution = memberPrice - appraisalMid * (ratio / 100);
    return {
      ratio,
      contribution_84: r1(contribution),
      safety_margin: r1(ev.value! - (acquisition + contribution)),
    };
  });

  // 분담금이 음수면 종전자산 추정이 신축 시세를 넘어선 것 — 이 구역에는 모델이 맞지 않는다.
  // 억지로 '환급' 으로 포장하지 않고 산출하지 않는다(잠금 유지).
  if (scenarios.some((s) => s.contribution_84 <= 0)) return base;

  base.scenarios = scenarios;
  return base;
}
