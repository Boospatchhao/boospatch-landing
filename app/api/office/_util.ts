/* /api/office 공통 — 플래그, DB, 응답 */
import { NextResponse } from 'next/server';
import { notFound } from 'next/navigation';
import { getOfficeDb } from '@/app/office/_data/db';
import type { Db } from '@/app/office/_data/dbx';
import { FF_OFFICE_MAP } from '@/app/office/_lib/flags';
import { parseFilter } from '@/app/office/_lib/filters';

/** 플래그가 꺼져 있으면 404. 수집 DB 가 없으면 503 응답을 돌려준다 */
export function openDb(): { db: Db; fail: null } | { db: null; fail: NextResponse } {
  if (!FF_OFFICE_MAP) notFound();
  const db = getOfficeDb();
  return db ? { db, fail: null } : { db: null, fail: NextResponse.json({ error: 'no_data' }, { status: 503 }) };
}

/** 조회 응답. 집계는 하루 한 번 바뀌므로 짧게 캐시한다 */
export const ok = (body: unknown, maxAge = 60) =>
  NextResponse.json(body, { headers: { 'Cache-Control': `public, s-maxage=${maxAge}, stale-while-revalidate=300` } });
export const bad = (error: string, status = 400, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error, ...extra }, { status });

export const filterOf = (req: Request) => parseFilter(new URL(req.url).searchParams);
export const paramsOf = (req: Request) => new URL(req.url).searchParams;
