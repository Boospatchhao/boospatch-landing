import { getUserDb } from '@/app/office/_data/db';
import { NextResponse } from 'next/server';
import { deletePhoto, photoStoreReady, setPrimary } from '@/app/office/_data/photos';
import { guard, noStore } from '../../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** PATCH {primary:true} → 대표 사진으로 (관리자) */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = (await guard(req)) ?? closed();
  if (g) return g;
  const id = Number((await params).id);
  const body = (await req.json().catch(() => ({}))) as { primary?: boolean };
  if (!Number.isInteger(id) || body.primary !== true) return noStore({ error: 'bad' }, 400);
  return (await setPrimary(getUserDb(), id)) ? noStore({ ok: true }) : noStore({ error: 'not_found' }, 404);
}
/** DELETE → 사진 지우기 (관리자) */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = (await guard(req)) ?? closed();
  if (g) return g;
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return noStore({ error: 'bad' }, 400);
  return (await deletePhoto(getUserDb(), id)) ? noStore({ ok: true }) : noStore({ error: 'not_found' }, 404);
}

/** 배포 환경에서는 사진 올리기를 숨긴다 (Storage 전환 전). 없는 주소처럼 404 */
function closed() {
  return photoStoreReady() ? null : NextResponse.json({ error: 'not_found' }, { status: 404 });
}
