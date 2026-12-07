import { NextResponse } from 'next/server';
import { ADMIN_COOKIE, adminEnabled, cookieFor } from '@/app/office/_data/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/office/admin/login {token} → 로그인 쿠키 (8시간). 토큰이 설정돼 있지 않으면 404 */
export async function POST(req: Request) {
  if (!adminEnabled()) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { token?: string };
  const v = cookieFor(String(body.token ?? ''));
  if (!v) return NextResponse.json({ error: 'token' }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, v, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 8 * 3600 });
  return res;
}
/** DELETE → 로그아웃 */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  return res;
}
