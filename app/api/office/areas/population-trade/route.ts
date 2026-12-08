import { parseBounds } from '@/app/office/_data/queries';
import { queryPopulationTrades } from '@/app/office/_data/queries_area';
import { bad, ok, openDb, paramsOf } from '../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/office/areas/population-trade?bbox=&daytype=wd|we → 지도 범위 안 상권 영역의 간소화 경계, 라벨 위치,
    0~23시 1ha당 인구·서울 상업지 평균 대비 배수·서울 상권 중 상위 % (캔버스 C-21). 재생을 위해 24시간 치를 한 번에 */
export async function GET(req: Request) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const sp = paramsOf(req);
  const b = parseBounds(sp.get('bbox'));
  if (!b) return bad('bbox');
  return ok((await queryPopulationTrades(db, b, sp.get('daytype') === 'we' ? 'we' : 'wd')), 3600);
}
