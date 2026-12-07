/* /api/office/admin 공통 — 관리자가 아니면 404 (있는지도 알려주지 않는다) */
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ADMIN_COOKIE, isAdmin } from '@/app/office/_data/adminAuth';
import { FF_OFFICE_MAP } from '@/app/office/_lib/flags';

export async function guard(req: Request): Promise<NextResponse | null> {
  const c = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!FF_OFFICE_MAP || !isAdmin(req.headers, c)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return null;
}
export const noStore = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
