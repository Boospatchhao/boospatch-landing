/* 임대료 제보 검수 + 현장조사 입력 (관리자, 다음 작업 [5]). 관리자가 아니면 404 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { getOfficeDb, getUserDb } from '@/app/office/_data/db';
import { searchBuildings } from '@/app/office/_data/queries';
import {
  addSurvey, applyReport, deleteSurvey, listReports, listSurveys, rejectReport, reportCounts, validateSurvey,
} from '@/app/office/_data/rentAdmin';
import { guard, noStore } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATUS = ['pending', 'applied', 'rejected'] as const;

/** 건물 id → 지번·주소·좌표 (office.db) */
function buildingsOf(ids: number[]): Map<number, any> {
  const db = getOfficeDb();
  const out = new Map<number, any>();
  if (!db || !ids.length) return out;
  const uniq = [...new Set(ids)];
  const rows = db.prepare(`SELECT id, jibun, jibun_addr, road_addr, name, kind, lat, lng FROM building WHERE id IN (${uniq.map(() => '?').join(',')})`).all(...uniq);
  for (const r of rows) out.set(r.id, r);
  return out;
}
const withBuilding = (rows: any[]) => {
  const m = buildingsOf(rows.map((r) => r.building_id));
  return rows.map((r) => ({ ...r, building: m.get(r.building_id) ?? null }));
};

/** GET ?q= 건물 찾기 / ?view=reports&status= 제보 목록 / ?view=surveys[&buildingId=] 조사 목록 */
export async function GET(req: Request) {
  const g = await guard(req);
  if (g) return g;
  const sp = new URL(req.url).searchParams;
  const u = getUserDb();
  if (sp.get('q') != null) {
    const db = getOfficeDb();
    return noStore({ items: db ? searchBuildings(db, sp.get('q') ?? '', 10) : [] });
  }
  if (sp.get('view') === 'surveys') {
    const bid = Number(sp.get('buildingId'));
    return noStore({ surveys: withBuilding(listSurveys(u, { buildingId: Number.isInteger(bid) && bid > 0 ? bid : undefined, limit: 100 })) });
  }
  const status = (STATUS as readonly string[]).includes(sp.get('status') ?? '') ? (sp.get('status') as typeof STATUS[number]) : 'pending';
  return noStore({ counts: reportCounts(u), reports: withBuilding(listReports(u, status)) });
}

/** POST {action:'survey', ...} 조사 넣기 / {action:'apply', reportId, area, basis, surveyDate, surveyor} 제보 반영 / {action:'reject', reportId} 반려 */
export async function POST(req: Request) {
  const g = await guard(req);
  if (g) return g;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return noStore({ error: 'body' }, 400);
  const u = getUserDb();
  if (body.action === 'reject') {
    return rejectReport(u, Number(body.reportId)) ? noStore({ ok: true }) : noStore({ error: 'report' }, 400);
  }
  if (body.action === 'apply') {
    const rid = Number(body.reportId);
    const rep = u.prepare('SELECT building_id FROM rent_report WHERE id=?').get(rid);
    const b = rep ? buildingsOf([rep.building_id]).get(rep.building_id) : null;
    if (!b) return noStore({ error: 'report' }, 400);
    const r = applyReport(u, rid, { area: body.area, basis: body.basis, surveyDate: body.surveyDate, surveyor: body.surveyor }, b);
    return r.ok ? noStore({ ok: true, surveyId: r.surveyId }, 201) : noStore({ error: r.field }, 400);
  }
  if (body.action === 'survey') {
    const v = validateSurvey(body);
    if (!v.ok) return noStore({ error: v.field }, 400);
    const b = buildingsOf([v.value.buildingId]).get(v.value.buildingId);
    if (!b) return noStore({ error: 'buildingId' }, 400);
    return noStore({ ok: true, id: addSurvey(u, v.value, b) }, 201);
  }
  return noStore({ error: 'action' }, 400);
}

/** DELETE ?id= 조사 한 행 지우기 (잘못 넣었거나 잘못 반영한 제보) */
export async function DELETE(req: Request) {
  const g = await guard(req);
  if (g) return g;
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return noStore({ error: 'id' }, 400);
  return deleteSurvey(getUserDb(), id) ? noStore({ ok: true }) : noStore({ error: 'not_found' }, 404);
}
