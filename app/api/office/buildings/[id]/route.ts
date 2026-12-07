import { getUserDb } from '@/app/office/_data/db';
import { queryDetail } from '@/app/office/_data/queries';
import { surveyRequestCount } from '@/app/office/_data/submissions';
import { primaryPhotos } from '@/app/office/_data/photos';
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
  // 관리자가 올린 대표 사진 (13-2): 상세 16:9, 반 높이 시트는 정사각 썸네일
  const p = primaryPhotos(getUserDb(), [detail.id]).get(detail.id);
  if (p) Object.assign(detail, { photoUrl: p.detailUrl, photoThumbUrl: p.thumbUrl, photoDate: p.shotDate, photoSource: p.source, photoSourceNote: p.sourceNote });
  return ok(detail, 30);
}
