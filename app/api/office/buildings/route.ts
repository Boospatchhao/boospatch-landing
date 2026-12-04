import { parseBounds, queryList } from '@/app/office/_data/queries';
import { bad, filterOf, ok, openDb, paramsOf } from '../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/buildings?bbox=&필터&cursor= → 실거래 건물 목록 (최근 거래순, 20개씩) */
export async function GET(req: Request) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const sp = paramsOf(req);
  const bounds = parseBounds(sp.get('bbox'));
  if (!bounds) return bad('bbox');
  return ok(queryList(db, bounds, filterOf(req), sp.get('cursor')));
}
