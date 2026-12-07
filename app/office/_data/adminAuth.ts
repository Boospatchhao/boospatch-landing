/* ==========================================================================
   오피스/건물 관리자 확인 (server-only) — 건물 사진 올리기 (기획서 13-2)
   · 토큰은 기존 관리자 화면과 같은 INTERNAL_ADMIN_TOKEN. 비어 있으면 전부 막는다 (기본값으로 열지 않는다)
   · 기존 방식(Authorization: Bearer / x-admin-token 헤더)에 더해, 브라우저에서 쓰도록 로그인 쿠키를 받는다.
     쿠키에는 토큰이 아니라 토큰의 해시를 넣는다
   ========================================================================== */
import { createHash, timingSafeEqual } from 'node:crypto';

export const ADMIN_COOKIE = 'office_admin';
const hash = (s: string) => createHash('sha256').update(`office-admin:${s}`).digest('hex');
function same(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export const adminEnabled = () => !!process.env.INTERNAL_ADMIN_TOKEN;
/** 로그인 쿠키 값 (토큰이 맞을 때만) */
export function cookieFor(token: string): string | null {
  const expected = process.env.INTERNAL_ADMIN_TOKEN ?? '';
  return expected && same(hash(token), hash(expected)) ? hash(expected) : null;
}
/** 헤더 토큰 또는 로그인 쿠키 */
export function isAdmin(h: { get(name: string): string | null }, cookie: string | undefined): boolean {
  const expected = process.env.INTERNAL_ADMIN_TOKEN ?? '';
  if (!expected) return false;
  const raw = h.get('authorization') ?? '';
  const token = raw.startsWith('Bearer ') ? raw.slice(7) : h.get('x-admin-token') ?? '';
  if (token && same(hash(token), hash(expected))) return true;
  return !!cookie && same(cookie, hash(expected));
}
