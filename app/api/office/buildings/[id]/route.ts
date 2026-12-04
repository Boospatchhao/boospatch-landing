import { getUserDb } from '@/app/office/_data/db';
import { queryDetail } from '@/app/office/_data/queries';
import { surveyRequestCount } from '@/app/office/_data/submissions';
import { bad, ok, openDb } from '../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/buildings/{id} → 건물 상세 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const { id } = await params;
  if (!/^\d+$/.test(id)) return bad('id');
  const detail = queryDetail(db, Number(id));
  if (!detail) return bad('not_found', 404);
  detail.surveyRequested = surveyRequestCount(getUserDb(), detail.dongCode);
  return ok(detail, 30);
}
