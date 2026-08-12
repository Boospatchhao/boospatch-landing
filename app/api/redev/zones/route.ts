import { NextRequest, NextResponse } from 'next/server';
import { notFound } from 'next/navigation';
import { getZones, ZONE_SOURCE } from '@/app/redev/_data';
import { LISTINGS } from '@/app/redev/_mock/listings';
import { FF_REDEV_MAP } from '@/app/redev/_lib/flags';
import { delay } from '../_util';
import type { Zone } from '@/app/redev/_lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/redev/zones?bbox={swLng},{swLat},{neLng},{neLat} → Zone[] */
export async function GET(req: NextRequest) {
  if (!FF_REDEV_MAP) notFound();
  await delay();

  const bbox = req.nextUrl.searchParams.get('bbox');
  const all = getZones();
  let zones: Zone[] = all;

  if (bbox) {
    const [swLng, swLat, neLng, neLat] = bbox.split(',').map(Number);
    if ([swLng, swLat, neLng, neLat].every((n) => Number.isFinite(n))) {
      zones = all.filter((z) => {
        const [lat, lng] = z.centroid;
        return lng >= swLng && lng <= neLng && lat >= swLat && lat <= neLat;
      });
    }
  }

  // listing_count 는 서버 집계값 — mock 에서도 실제 매물 수와 어긋나지 않게 맞춘다
  const withCounts = zones.map((z) => ({
    ...z,
    list_meta: { ...z.list_meta, listing_count: (LISTINGS[z.zone_id] ?? []).length },
  }));

  return NextResponse.json(withCounts, { headers: { 'x-redev-source': ZONE_SOURCE } });
}
