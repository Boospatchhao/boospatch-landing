import { NextRequest, NextResponse } from 'next/server';
import { notFound } from 'next/navigation';
import { getZones, getBrief, getTrades } from '@/app/redev/_data';
import { lookupBuilding } from '@/app/redev/_data/bldrgst';
import { FF_REDEV_MAP } from '@/app/redev/_lib/flags';
import { ANALYZER_FREE_QUOTA } from '@/app/redev/_lib/constants';
import { delay } from '../_util';
import type { AnalyzeRequest, AnalyzeResult } from '@/app/redev/_lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * POST /api/redev/analyze-listing
 * stateless — 입력값·결과를 서버에 저장하지 않는다.
 * 쿼터 사용량은 클라이언트가 x-redev-analyze-used 헤더로 전달한다.
 */
export async function POST(req: NextRequest) {
  if (!FF_REDEV_MAP) notFound();

  const body = (await req.json()) as AnalyzeRequest;
  const address = (body.address ?? '').trim();
  const price = Number(body.asking_price_100m) || 0;

  const isMember = req.headers.get('x-redev-member') === 'true';
  const used = Math.max(0, Number(req.headers.get('x-redev-analyze-used') ?? '0') || 0);
  const quota = { used, limit: ANALYZER_FREE_QUOTA, is_member: isMember };

  await delay();

  // ── 건축물대장 매칭 — 주소 → V-World(PNU) → 건축HUB 표제부/전유부 ──────
  const bld = address ? await lookupBuilding(address) : null;
  if (!bld || bld.units.length === 0) {
    // 대장에서 확인되지 않는 주소 → COPY.addrNotFound 렌더
    const res: AnalyzeResult = {
      matched: null, zone: null, nearby_zones: [], metrics: null,
      basis_sample_count: 0, quota,
    };
    return NextResponse.json(res);
  }

  const unit = bld.units.find((u) => u.ho === body.ho) ?? bld.units[0];

  // ── 구역 매칭: 물건 좌표가 구역 폴리곤 안에 있는지로 판정한다 ──────────
  // (구역명 문자열 매칭은 '창신동 물건 → 사직제2구역' 처럼 엉뚱하게 붙는다 — 실측)
  const ZONES = getZones();
  const [plat, plng] = bld.point;

  const inRing = (x: number, y: number, ring: number[][]) => {
    let inside = false;
    for (let i = 0; i < ring.length - 1; i++) {
      const [x0, y0] = ring[i];
      const [x1, y1] = ring[i + 1];
      if ((y0 > y) !== (y1 > y)) {
        const xin = ((x1 - x0) * (y - y0)) / (y1 - y0) + x0;
        if (x < xin) inside = !inside;
      }
    }
    return inside;
  };

  const hit = (plat && plng)
    ? ZONES.find((z) => inRing(plng, plat, z.geom_geojson.coordinates[0]))
    : undefined;

  /** 폴리곤 밖이면 가까운 구역 3곳을 인근으로 제시한다 */
  const nearby = (plat && plng)
    ? [...ZONES]
        .map((z) => ({
          z,
          d: (z.centroid[0] - plat) ** 2 + ((z.centroid[1] - plng) * 0.8) ** 2,
        }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 3)
        .map(({ z }) => ({
          zone_id: z.zone_id, name: z.name, biz_type: z.biz_type,
          exclusive_ppy_10k: z.list_meta.exclusive_ppy_10k,
        }))
    : [];

  /* ── 대지지분 우선순위 ───────────────────────────────────────────────
   * 1) 이 물건의 실거래 대지권면적(landAr)
   * 2) 같은 건물 타 호수 실거래로 검증된 대장 배분 (오차 10% 이내)
   * 3) 대장 배분 단독 — 화면에 '전유면적 비율 기준 산정' 캡션을 단다
   */
  const zoneTrades = hit ? getTrades(hit.zone_id) : [];
  const sameBuilding = zoneTrades.filter(
    (t) => !t.is_zone_estimated && t.land_share_py !== null && t.addr.startsWith(bld.jibun),
  );
  const sameUnit = sameBuilding.find(
    (t) => t.exclusive_py !== null && Math.abs(t.exclusive_py - unit.exclusive_py) <= 0.5,
  );

  let landShare = unit.land_share_py;
  let landBasis: 'trade' | 'verified' | 'registry' | null = landShare === null ? null : 'registry';

  if (sameUnit) {
    landShare = sameUnit.land_share_py;
    landBasis = 'trade';
  } else if (landShare !== null && sameBuilding.length > 0) {
    const ok = sameBuilding.some((t) => {
      const ratio = (t.land_share_py as number) / landShare!;
      return ratio > 0.9 && ratio < 1.1;
    });
    if (ok) landBasis = 'verified';
  }

  const matched = {
    jibun: bld.jibun || address,
    kind: bld.kind,
    approval_year: bld.approval_year ?? 0,
    exclusive_py: unit.exclusive_py,
    // 대지권 산출 근거가 없으면 null — 화면은 '대지지분 확인 중' 을 표시한다
    land_share_py: landShare,
    land_share_basis: landBasis,
    ho_options: bld.units.map((u) => u.ho),
  };

  if (!hit) {
    const res: AnalyzeResult = {
      matched, zone: null,
      nearby_zones: nearby,
      metrics: null, basis_sample_count: 0, quota,
    };
    return NextResponse.json(res);
  }

  const brief = getBrief(hit);
  if (!brief) return NextResponse.json({ matched, zone: null, nearby_zones: [], metrics: null, basis_sample_count: 0, quota } satisfies AnalyzeResult);
  const exhausted = !isMember && used >= ANALYZER_FREE_QUOTA;

  const res: AnalyzeResult = {
    matched,
    zone: {
      zone_id: hit.zone_id, name: hit.name, biz_type: hit.biz_type,
      current_status: hit.progress.current_status.label, brief_mode: brief.mode,
      boundary_kind: hit.boundary_kind,
    },
    nearby_zones: [],
    metrics: exhausted ? null : {
      cho_tu: [r1(price * 0.42), r1(price * 0.5)],
      est_premium: [r1(price * 0.18), r1(price * 0.26)],
      contribution_band: brief.mode === 'A' ? null : [r1(price * 0.45), r1(price * 0.55)],
      safety_margin: brief.mode === 'A' ? null : [r1(price * 0.28), r1(price * 0.42)],
    },
    basis_sample_count: brief.basis.sample_count,
    quota,
  };
  return NextResponse.json(res);
}
