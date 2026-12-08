import { NextResponse } from 'next/server';
import { ADMIN_COOKIE, adminEnabled, clearFails, clientIp, cookieFor, ipAllowed, lockedFor, recordFail } from '@/app/office/_data/adminAuth';
import { getUserDb } from '@/app/office/_data/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/office/admin/login {token} → 로그인 쿠키 (12시간).
 *  토큰이 설정돼 있지 않거나 허용된 접속 주소가 아니면 404. 5번 틀리면 15분 잠금(429) */
export async function POST(req: Request) {
  if (!adminEnabled() || !ipAllowed(req.headers)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const db = getUserDb(), ip = clientIp(req.headers);
  const wait = (await lockedFor(db, ip));
  if (wait) return NextResponse.json({ error: 'locked', retryAfterSec: wait }, { status: 429, headers: { 'Retry-After': String(wait) } });
  const body = (await req.json().catch(() => ({}))) as { token?: string };
  const v = cookieFor(String(body.token ?? ''));
  if (!v) {
    const locked = (await recordFail(db, ip));
    return locked
      ? NextResponse.json({ error: 'locked', retryAfterSec: locked }, { status: 429, headers: { 'Retry-After': String(locked) } })
      : NextResponse.json({ error: 'token' }, { status: 401 });
  }
  (await clearFails(db, ip));
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, v, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 12 * 3600 });
  return res;
}
/** DELETE → 로그아웃 */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
  return res;
}
