import { NextResponse } from 'next/server';
import { getUserDb } from '@/app/office/_data/db';
import { cleanDeviceId, rateLimited, requestSurvey } from '@/app/office/_data/submissions';
import { bad, openDb } from '../_util';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/office/survey-requests { dongCode, deviceId } → 조사 요청 (같은 기기·같은 동은 하루 한 번) */
export async function POST(req: Request) {
  const { db, fail } = openDb();
  if (fail) return fail;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return bad('body');
  const device = cleanDeviceId(body.deviceId);
  if (!device) return bad('device');
  if (rateLimited(device)) return bad('too_many', 429);
  const dong = typeof body.dongCode === 'string' ? body.dongCode : '';
  if (!(await db.prepare("SELECT 1 FROM area_stat WHERE code=? AND level='dong'").get(dong))) return bad('dong');
  const r = (await requestSurvey(getUserDb(), dong, device));
  return NextResponse.json({ ok: true, counted: r.counted, total: r.total }, { status: r.counted ? 201 : 200 });
}
