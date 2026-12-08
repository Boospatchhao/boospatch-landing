import { searchBuildings } from '@/app/office/_data/queries';
import { searchPlaces } from '@/app/office/_data/geosearch';
import { ok, openDb, paramsOf } from '../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/search?q= → 건물, 주소, 장소(역) 후보와 좌표 */
export async function GET(req: Request) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const q = (paramsOf(req).get('q') ?? '').trim().slice(0, 60);
  if (q.length < 2) return ok({ items: [] });
  const own = (await searchBuildings(db, q));
  const ext = await searchPlaces(q);
  return ok({ items: [...own, ...ext.items].slice(0, 10), partial: ext.failed }, 300);
}
