import { parseBounds } from '@/app/office/_data/queries';
import { queryPopulationGrid } from '@/app/office/_data/queries_area';
import { bad, ok, openDb, paramsOf } from '../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/areas/population-grid?bbox=&daytype=wd|we → 지도 범위 안 250m 격자의 시각별 인구 24개 (기획서 12-13).
    재생을 위해 24시간 치를 한 번에 준다. 5단계 색과 배수는 화면이 서울 상업지 평균으로 나눠 정한다 */
export async function GET(req: Request) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const sp = paramsOf(req);
  const b = parseBounds(sp.get('bbox'));
  if (!b) return bad('bbox');
  const dt = sp.get('daytype') === 'we' ? 'we' : 'wd';
  return ok((await queryPopulationGrid(db, b, dt)), 3600);
}
