import { NextResponse } from 'next/server';
import { notFound } from 'next/navigation';
import { LISTINGS, COLLECTED_AT } from '@/app/redev/_mock/listings';
import { FF_REDEV_MAP, FF_REDEV_LISTINGS } from '@/app/redev/_lib/flags';
import { delay } from '../../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/redev/zones/{zone_id}/listings → { items, collected_at }
 * FF_REDEV_LISTINGS off 면 라우트 자체가 없다 (클라이언트도 호출하지 않음).
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ zone_id: string }> },
) {
  if (!FF_REDEV_MAP || !FF_REDEV_LISTINGS) notFound();
  const { zone_id } = await params;
  await delay();
  return NextResponse.json({ items: LISTINGS[zone_id] ?? [], collected_at: COLLECTED_AT });
}
