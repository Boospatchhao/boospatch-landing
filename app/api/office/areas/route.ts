import { queryAreas, parseBounds } from '@/app/office/_data/queries';
import { bad, ok, openDb, paramsOf } from '../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/areas?level=gu|dong&bbox=swLng,swLat,neLng,neLat → 말풍선 */
export async function GET(req: Request) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const sp = paramsOf(req);
  const level = sp.get('level');
  if (level !== 'gu' && level !== 'dong') return bad('level');
  const bounds = parseBounds(sp.get('bbox'));
  if (level === 'dong' && !bounds) return bad('bbox');
  return ok((await queryAreas(db, level, bounds)), 300);
}
