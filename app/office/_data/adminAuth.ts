/* ==========================================================================
   오피스/건물 관리자 확인 (server-only) — 건물 사진 올리기 (기획서 13-2)
   · 토큰은 기존 관리자 화면과 같은 INTERNAL_ADMIN_TOKEN. 비어 있으면 전부 막는다 (기본값으로 열지 않는다)
   · 접속 주소 제한(ADMIN_ALLOWED_IPS) + 로그인 5번 실패 시 15분 잠금 (2026-12-08)
   · 기존 방식(Authorization: Bearer / x-admin-token 헤더)에 더해, 브라우저에서 쓰도록 로그인 쿠키를 받는다.
     쿠키에는 토큰이 아니라 토큰의 해시를 넣는다
   ========================================================================== */
import type { Db } from './dbx';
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
/* ── 접속 IP 제한 (2026-12-08 대표 지시) ────────────────────────────────────
   ADMIN_ALLOWED_IPS: 쉼표로 나눈 IPv4 주소나 대역(예: 203.0.113.7, 198.51.100.0/24). 값은 대표가 넣는다.
   비어 있으면 이 컴퓨터(로컬)에서만 열린다 — 값을 안 넣은 채 배포돼도 밖에서는 못 들어온다 */
type Headers = { get(name: string): string | null };
const LOCAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1', 'local']);
export function clientIp(h: Headers): string {
  // 배포 환경(Vercel)은 x-forwarded-for 맨 앞에 실제 접속 주소를 넣는다. 헤더가 없으면 프록시 없이 직접 붙은 로컬이다
  const f = (h.get('x-forwarded-for') ?? '').split(',')[0]!.trim() || (h.get('x-real-ip') ?? '').trim();
  return f || 'local';
}
const v4 = (ip: string): number | null => {
  const m = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.some((x) => x > 255) ? null : ((p[0]! << 24) | (p[1]! << 16) | (p[2]! << 8) | p[3]!) >>> 0;
};
export function ipAllowed(h: Headers): boolean {
  const ip = clientIp(h);
  const rules = (process.env.ADMIN_ALLOWED_IPS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!rules.length) return LOCAL.has(ip);
  if (LOCAL.has(ip)) return true;
  const n = v4(ip);
  return rules.some((r) => {
    if (r === ip) return true;
    const [base, bits] = r.split('/');
    const b = v4(base ?? ''), k = bits == null ? 32 : Number(bits);
    if (n == null || b == null || !(k >= 0 && k <= 32)) return false;
    const mask = k === 0 ? 0 : (0xffffffff << (32 - k)) >>> 0;
    return (n & mask) >>> 0 === (b & mask) >>> 0;
  });
}

/* ── 로그인 시도 제한: 5번 틀리면 15분 잠금 (접속 주소별). office_user.db 에 적어 서버가 여러 대여도 같이 센다 ── */
export const LOGIN_MAX_FAILS = 5;
export const LOGIN_LOCK_MS = 15 * 60_000;
export const LOGIN_FAIL_DDL = `CREATE TABLE IF NOT EXISTS admin_login_fail(ip TEXT PRIMARY KEY, fails INTEGER NOT NULL, first_at INTEGER NOT NULL, locked_until INTEGER NOT NULL DEFAULT 0);`;
/** 잠겨 있으면 풀릴 때까지 남은 초, 아니면 0 */
export async function lockedFor(db: Db, ip: string, now = Date.now()): Promise<number> {
  await db.exec(LOGIN_FAIL_DDL);
  const r = (await db.prepare('SELECT locked_until FROM admin_login_fail WHERE ip=?').get(ip));
  return r && r.locked_until > now ? Math.ceil((r.locked_until - now) / 1000) : 0;
}
/** 틀린 시도를 적는다. 15분 안에 5번째면 잠근다. 돌려주는 값: 잠겼으면 남은 초, 아니면 0 */
export async function recordFail(db: Db, ip: string, now = Date.now()): Promise<number> {
  await db.exec(LOGIN_FAIL_DDL);
  const r = (await db.prepare('SELECT fails, first_at FROM admin_login_fail WHERE ip=?').get(ip));
  const fresh = !r || now - r.first_at > LOGIN_LOCK_MS;
  const fails = fresh ? 1 : r.fails + 1;
  const locked = fails >= LOGIN_MAX_FAILS ? now + LOGIN_LOCK_MS : 0;
  (await db.prepare(`INSERT INTO admin_login_fail(ip, fails, first_at, locked_until) VALUES(?,?,?,?)
              ON CONFLICT(ip) DO UPDATE SET fails=excluded.fails, first_at=excluded.first_at, locked_until=excluded.locked_until`)
    .run(ip, locked ? 0 : fails, fresh ? now : r.first_at, locked));
  return locked ? Math.ceil(LOGIN_LOCK_MS / 1000) : 0;
}
export async function clearFails(db: Db, ip: string): Promise<void> {
  await db.exec(LOGIN_FAIL_DDL);
  (await db.prepare('DELETE FROM admin_login_fail WHERE ip=?').run(ip));
}

/** 헤더 토큰 또는 로그인 쿠키. 허용된 접속 주소가 아니면 토큰이 맞아도 관리자가 아니다 */
export function isAdmin(h: Headers, cookie: string | undefined): boolean {
  const expected = process.env.INTERNAL_ADMIN_TOKEN ?? '';
  if (!expected) return false;
  if (!ipAllowed(h)) return false;
  const raw = h.get('authorization') ?? '';
  const token = raw.startsWith('Bearer ') ? raw.slice(7) : h.get('x-admin-token') ?? '';
  if (token && same(hash(token), hash(expected))) return true;
  return !!cookie && same(cookie, hash(expected));
}
