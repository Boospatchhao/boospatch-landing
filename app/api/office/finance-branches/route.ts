import { financeBranches } from '@/app/office/_data/kakao';
import { inSeoul } from '@/app/office/_data/queries';
import { FINANCE } from '@/app/office/_lib/constants';
import { bad, ok, openDb, paramsOf } from '../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/finance-branches?lat=&lng=&radius= → 지도 중심 기준 금융 지점 (지도 레이어용) */
export async function GET(req: Request) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const sp = paramsOf(req);
  const lat = Number(sp.get('lat')), lng = Number(sp.get('lng'));
  if (!sp.get('lat') || !sp.get('lng') || !Number.isFinite(lat) || !Number.isFinite(lng)) return bad('center');
  const radius = Math.min(1000, Math.max(100, Number(sp.get('radius')) || FINANCE.radiusM));
  if (!(await inSeoul(db, lat, lng))) return ok({ available: true, outOfService: true, radiusM: radius, fetchedAt: null, securities: 0, banks: 0, nearestSecuritiesM: null, nearestBankM: null, brands: [], branches: [] });
  return ok(await financeBranches(lat, lng, radius), 300);
}
