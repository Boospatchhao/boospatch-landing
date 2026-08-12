import { NextResponse } from 'next/server';
import { notFound } from 'next/navigation';
import { getTrades } from '@/app/redev/_data';
import { FF_REDEV_MAP } from '@/app/redev/_lib/flags';
import { delay } from '../../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/redev/zones/{zone_id}/trades → ZoneTrade[] (패널 열릴 때 지연 로드) */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ zone_id: string }> },
) {
  if (!FF_REDEV_MAP) notFound();
  const { zone_id } = await params;
  await delay();
  return NextResponse.json(getTrades(zone_id));
}
