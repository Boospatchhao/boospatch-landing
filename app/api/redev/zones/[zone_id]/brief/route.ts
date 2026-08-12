import { NextResponse } from 'next/server';
import { notFound } from 'next/navigation';
import { getBrief, getZone } from '@/app/redev/_data';
import { FF_REDEV_MAP } from '@/app/redev/_lib/flags';
import { delay } from '../../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/redev/zones/{zone_id}/brief → ZoneBrief (모드 분기는 서버 책임) */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ zone_id: string }> },
) {
  if (!FF_REDEV_MAP) notFound();
  const { zone_id } = await params;
  const zone = getZone(zone_id);
  const brief = zone ? getBrief(zone) : null;
  if (!brief) return NextResponse.json({ error: 'not found' }, { status: 404 });
  await delay();
  return NextResponse.json(brief);
}
