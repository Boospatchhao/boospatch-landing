import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextResponse } from 'next/server';
import { PHOTO_DIR, safePhotoFile } from '@/app/office/_data/photos';
import { FF_OFFICE_MAP } from '@/app/office/_lib/flags';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** GET /api/office/photos/{file} → 관리자가 올린 건물 사진. 파일 이름은 우리가 만든 형식만 받는다 */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!FF_OFFICE_MAP || !safePhotoFile(file)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const path = join(PHOTO_DIR, file);
  if (!existsSync(path)) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return new NextResponse(readFileSync(path), {
    headers: { 'Content-Type': TYPES[file.split('.').pop()!], 'Cache-Control': 'public, max-age=86400, immutable', 'X-Content-Type-Options': 'nosniff' },
  });
}
