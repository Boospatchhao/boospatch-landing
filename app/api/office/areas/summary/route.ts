import { querySummary } from '@/app/office/_data/queries';
import { bad, ok, openDb, paramsOf } from '../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/areas/summary?lat=&lng=&level=gu|dong|parcel → 이 지역 요약 */
export async function GET(req: Request) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const sp = paramsOf(req);
  const lat = Number(sp.get('lat')), lng = Number(sp.get('lng'));
  const level = sp.get('level');
  if (!sp.get('lat') || !sp.get('lng') || !Number.isFinite(lat) || !Number.isFinite(lng)) return bad('center');
  if (level !== 'gu' && level !== 'dong' && level !== 'parcel') return bad('level');
  return ok((await querySummary(db, lat, lng, level)), 300);
}
