import { queryCount, queryUnknown } from '@/app/office/_data/queries';
import { filterOf, ok, openDb } from '../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/buildings/count?필터 → 조건에 맞는 건물 수 */
export async function GET(req: Request) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const f = filterOf(req);
  // unknown: 용도지역·도로 필터를 켰을 때 그 값이 아직 없어 빠진 건물 수 (필터 아래 보조 글자용)
  return ok({ count: (await queryCount(db, f)), unknown: (await queryUnknown(db, f)) });
}
