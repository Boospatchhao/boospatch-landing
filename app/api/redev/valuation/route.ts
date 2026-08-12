import { NextRequest, NextResponse } from 'next/server';
import { notFound } from 'next/navigation';
import { getValuation, getZone } from '@/app/redev/_data';
import { FF_REDEV_MAP } from '@/app/redev/_lib/flags';
import { delay } from '../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/redev/valuation?zone_id=...
 * 자사 실거래 DB 는 서버에서만 접근한다. 프론트는 이 라우트만 본다.
 * 산출 실패(표본 부족·DB 미가용)여도 200 으로 null 을 돌려준다 — 화면이 깨지지 않게.
 */
export async function GET(req: NextRequest) {
  if (!FF_REDEV_MAP) notFound();

  const zoneId = req.nextUrl.searchParams.get('zone_id');
  if (!zoneId) return NextResponse.json({ error: 'zone_id required' }, { status: 400 });

  const zone = getZone(zoneId);
  if (!zone) return NextResponse.json({ error: 'not found' }, { status: 404 });

  await delay();
  return NextResponse.json(getValuation(zone));
}
