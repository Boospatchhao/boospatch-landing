import { financeBranches } from '@/app/office/_data/kakao';
import { queryArea } from '@/app/office/_data/queries_area';
import { bad, ok, openDb } from '../../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/buildings/{id}/area → 주변 상권 (입지 결론, 상권 구조, 유동인구, 지하철).
    건물 상세 첫 응답과 따로 부른다. 상세가 먼저 뜨고 이 블록은 뒤에 채워진다 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const { id } = await params;
  if (!/^[0-9]+$/.test(id)) return bad('id');
  const b = (await db.prepare('SELECT lat, lng FROM building WHERE id=?').get(Number(id))) as { lat: number; lng: number } | undefined;
  if (!b) return bad('not_found', 404);
  const f = await financeBranches(b.lat, b.lng);
  // 조건 5번은 증권사·은행만 본다. 저축은행·상호금융은 근거 문구에만 (13-5)
  const area = (await queryArea(db, Number(id), {
    available: f.available, securities: f.available ? f.securities : null, banks: f.available ? f.banks : null,
    savings: f.available ? f.counts.savings : null, coops: f.available ? f.counts.coop : null,
  }));
  return ok(area, 300);
}
