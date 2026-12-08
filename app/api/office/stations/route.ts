import { parseBounds } from '@/app/office/_data/queries';
import { queryStations } from '@/app/office/_data/queries_area';
import { bad, ok, openDb, paramsOf } from '../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/stations?bbox= → 지도 범위 안 지하철역 (금융 지점 레이어와 함께 보여준다) */
export async function GET(req: Request) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const b = parseBounds(paramsOf(req).get('bbox'));
  if (!b) return bad('bbox');
  return ok({ stations: (await queryStations(db, b)) }, 3600);
}
