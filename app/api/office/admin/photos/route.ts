import { getOfficeDb, getUserDb } from '@/app/office/_data/db';
import { NextResponse } from 'next/server';
import { addPhoto, listPhotos, photoStoreReady, validatePhoto, type PhotoSource } from '@/app/office/_data/photos';
import { searchBuildings } from '@/app/office/_data/queries';
import { guard, noStore } from '../_guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET ?q=검색어 → 건물 찾기, ?buildingId= → 그 건물의 사진 목록 (관리자) */
export async function GET(req: Request) {
  const g = (await guard(req)) ?? closed();
  if (g) return g;
  const sp = new URL(req.url).searchParams;
  const db = getOfficeDb();
  if (sp.get('q') != null) return noStore({ items: db ? (await searchBuildings(db, sp.get('q') ?? '', 10)) : [] });
  const id = Number(sp.get('buildingId'));
  if (!Number.isInteger(id) || id <= 0) return noStore({ error: 'buildingId' }, 400);
  const b = db?.prepare('SELECT id, jibun, jibun_addr, name FROM building WHERE id=?').get(id) ?? null;
  return noStore({ building: b, photos: (await listPhotos(getUserDb(), id)) });
}

/** POST multipart (buildingId, file, shotDate, source, sourceNote, isFront, uploader) → 사진 올리기 (관리자).
    원본과 썸네일(정사각 160), 상세용(16:9, 840)을 만든다 */
export async function POST(req: Request) {
  const g = (await guard(req)) ?? closed();
  if (g) return g;
  const form = await req.formData().catch(() => null);
  if (!form) return noStore({ error: 'form' }, 400);
  const file = form.get('file');
  const db = getOfficeDb();
  const buildingId = Number(form.get('buildingId'));
  if (!db?.prepare('SELECT 1 FROM building WHERE id=?').get(buildingId)) return noStore({ error: 'buildingId' }, 400);
  const p = {
    buildingId, bytes: file instanceof File ? Buffer.from(await file.arrayBuffer()) : Buffer.alloc(0), mime: file instanceof File ? file.type : '',
    shotDate: (form.get('shotDate') as string) || null, source: String(form.get('source') ?? '') as PhotoSource,
    sourceNote: (form.get('sourceNote') as string)?.trim() || null, isFront: form.get('isFront') === '1', uploader: String(form.get('uploader') ?? '').trim(),
  };
  const err = validatePhoto(p);
  if (err) return noStore({ error: err }, 400);
  try {
    return noStore({ photo: await addPhoto(getUserDb(), p) }, 201);
  } catch {
    return noStore({ error: 'image' }, 400);   // 이미지로 읽을 수 없는 파일
  }
}

/** 배포 환경에서는 사진 올리기를 숨긴다 (Storage 전환 전). 없는 주소처럼 404 */
function closed() {
  return photoStoreReady() ? null : NextResponse.json({ error: 'not_found' }, { status: 404 });
}
