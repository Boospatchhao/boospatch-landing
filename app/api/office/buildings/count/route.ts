import { queryCount } from '@/app/office/_data/queries';
import { filterOf, ok, openDb } from '../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/buildings/count?필터 → 조건에 맞는 건물 수 */
export async function GET(req: Request) {
  const { db, fail } = openDb();
  if (fail) return fail;
  return ok({ count: (await queryCount(db, filterOf(req))) });
}
