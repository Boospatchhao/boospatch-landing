import { getUserDb } from '@/app/office/_data/db';
import { queryDetail } from '@/app/office/_data/queries';
import { surveyRequestCount } from '@/app/office/_data/submissions';
import { primaryPhotos } from '@/app/office/_data/photos';
import { userSurveySource } from '@/app/office/_data/rentAdmin';
import { bad, ok, openDb } from '../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/buildings/{id} → 건물 상세 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const { id } = await params;
  if (!/^\d+$/.test(id)) return bad('id');
  // 현장조사 원본은 관리자 화면이 쓰는 office_user.db. 화면 확인용 픽스처 DB(OFFICE_DB_FILE)는 픽스처 안의 조사를 그대로 쓴다
  const detail = (await queryDetail(db, Number(id), process.env.OFFICE_DB_FILE ? {} : { userSurveys: (await userSurveySource(getUserDb())) }));
  if (!detail) return bad('not_found', 404);
  detail.surveyRequested = (await surveyRequestCount(getUserDb(), detail.dongCode));
  // 관리자가 올린 대표 사진 (13-2): 상세 16:9, 반 높이 시트는 정사각 썸네일
  const p = (await primaryPhotos(getUserDb(), [detail.id])).get(detail.id);
  if (p) Object.assign(detail, { photoUrl: p.detailUrl, photoThumbUrl: p.thumbUrl, photoDate: p.shotDate, photoSource: p.source, photoSourceNote: p.sourceNote });
  return ok(detail, 30);
}
