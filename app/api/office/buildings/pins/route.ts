import { parseBounds, queryPins } from '@/app/office/_data/queries';
import { bad, filterOf, ok, openDb, paramsOf } from '../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/buildings/pins?bbox=&필터 → 건물 핀 (최대 300개) */
export async function GET(req: Request) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const bounds = parseBounds(paramsOf(req).get('bbox'));
  if (!bounds) return bad('bbox');
  const z = Number(paramsOf(req).get('z'));
  return ok((await queryPins(db, bounds, filterOf(req), paramsOf(req).get('shape') !== '0', Number.isFinite(z) && z > 0 ? z : null)));
}
