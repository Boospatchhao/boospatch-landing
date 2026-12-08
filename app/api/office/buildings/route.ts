import { getUserDb } from '@/app/office/_data/db';
import { primaryPhotos } from '@/app/office/_data/photos';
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
  const res = (await queryList(db, bounds, filterOf(req), sp.get('cursor')));
  // 관리자가 올린 대표 사진의 썸네일(정사각 160) (13-2)
  const photos = (await primaryPhotos(getUserDb(), res.rows.map((r) => r.id)));
  for (const r of res.rows) { const p = photos.get(r.id); if (p) r.photoUrl = p.thumbUrl; }
  return ok(res, 30);
}
