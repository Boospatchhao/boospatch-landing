import { NextResponse } from 'next/server';
import { getUserDb } from '@/app/office/_data/db';
import { cleanDeviceId, insertRentReport, rateLimited, validateRentReport } from '@/app/office/_data/submissions';
import { bad, openDb } from '../../../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/office/buildings/{id}/rent-reports → 임대료 알려주기 (검수 대기로 저장) */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const { id } = await params;
  if (!/^\d+$/.test(id)) return bad('id');
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return bad('body');
  const device = cleanDeviceId((body as Record<string, unknown>).deviceId);
  if (!device) return bad('device');
  if (rateLimited(device)) return bad('too_many', 429);
  if (!(await db.prepare('SELECT 1 FROM building WHERE id=?').get(Number(id)))) return bad('not_found', 404);
  const v = validateRentReport(body);
  if (!v.ok) return bad('invalid', 400, { field: v.field });
  (await insertRentReport(getUserDb(), Number(id), v.value, device));
  return NextResponse.json({ ok: true, status: 'pending' }, { status: 201 });
}
