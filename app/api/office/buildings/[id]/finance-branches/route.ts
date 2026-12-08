import { financeBranches } from '@/app/office/_data/kakao';
import { bad, ok, openDb } from '../../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/buildings/{id}/finance-branches → 반경 500m 증권사와 은행 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const { id } = await params;
  if (!/^[0-9]+$/.test(id)) return bad('id');
  const b = (await db.prepare('SELECT lat, lng FROM building WHERE id=?').get(Number(id))) as { lat: number; lng: number } | undefined;
  if (!b) return bad('not_found', 404);
  return ok(await financeBranches(b.lat, b.lng), 300);
}
