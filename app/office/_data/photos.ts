/* ==========================================================================
   건물 사진 (기획서 13-2) — 관리자가 올리는 구조까지만 (server-only)
   · 저장: office_user.db 의 building_photo + data/office/photos/ (git 에 올리지 않는다)
   · 크기: 원본 + 썸네일(정사각 160px) + 상세용(16:9, 폭 840px)
   · 대표 사진 하나. 첫 사진은 자동으로 대표
   · 지도 서비스(거리뷰 등) 화면을 자동으로 캡처하거나 수집하는 기능은 만들지 않는다.
     어떤 이미지를 올릴지는 약관 확인 결과에 따라 운영에서 정한다 (13-2, 11장 2번)
   ========================================================================== */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Db } from './dbx';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
export const PHOTO_DIR = join(process.cwd(), 'data', 'office', 'photos');
/** 사진 파일을 저장하고 내줄 수 있는 환경인지. 사진 파일은 아직 서버 폴더에 둔다(Storage 전환 전).
 *  Vercel 은 폴더에 쓴 파일이 남지 않으므로 배포 환경에서는 사진 올리기를 숨기고(관리 화면·API 404),
 *  이 PC 에서 올린 사진의 행이 DB 에 있어도 화면에 붙이지 않는다 (파일이 없어 깨진 그림이 된다).
 *  보기 순서(직접 찍은 사진 → 거리뷰 → 지도)는 그대로다 (2026-12-08 대표 결정) */
export const photoStoreReady = (): boolean => !process.env.VERCEL;
export const PHOTO_SIZES = { thumb: 160, detailW: 840, detailH: 473 } as const;
export const PHOTO_MAX_BYTES = 15 * 1024 * 1024;
export const PHOTO_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export type PhotoSource = 'field' | 'map_service';

export const PHOTO_DDL = `
CREATE TABLE IF NOT EXISTS building_photo (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building_id INTEGER NOT NULL,
  orig_file TEXT NOT NULL, thumb_file TEXT NOT NULL, detail_file TEXT NOT NULL,
  shot_date TEXT,                    -- 촬영 또는 캡처 날짜 YYYY-MM-DD
  source TEXT NOT NULL,              -- field(현장 촬영) | map_service(지도 서비스 화면)
  source_note TEXT,                  -- 출처 표기 (예: 서비스 이름)
  is_front INTEGER NOT NULL DEFAULT 0,   -- 정문이 보이는 사진
  is_primary INTEGER NOT NULL DEFAULT 0, -- 대표 사진
  uploader TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_building_photo_b ON building_photo(building_id, is_primary);
`;

export interface PhotoRow {
  id: number; buildingId: number; thumbUrl: string; detailUrl: string; origUrl: string;
  shotDate: string | null; source: PhotoSource; sourceNote: string | null; isFront: boolean; isPrimary: boolean;
  uploader: string; createdAt: string;
}
export const photoUrl = (file: string) => `/api/office/photos/${file}`;
const row = (r: any): PhotoRow => ({
  id: r.id, buildingId: r.building_id, thumbUrl: photoUrl(r.thumb_file), detailUrl: photoUrl(r.detail_file), origUrl: photoUrl(r.orig_file),
  shotDate: r.shot_date, source: r.source, sourceNote: r.source_note, isFront: !!r.is_front, isPrimary: !!r.is_primary,
  uploader: r.uploader, createdAt: r.created_at,
});

export async function listPhotos(userDb: Db, buildingId: number): Promise<PhotoRow[]> {
  return (await userDb.prepare('SELECT * FROM building_photo WHERE building_id=? ORDER BY is_primary DESC, id DESC').all(buildingId)).map(row);
}

/** 건물 여러 개의 대표 사진 (목록 썸네일) */
export async function primaryPhotos(userDb: Db, ids: number[]): Promise<Map<number, PhotoRow>> {
  if (!photoStoreReady()) return new Map();   // 배포 환경: 파일이 없으니 사진이 없는 것으로 본다 (거리뷰 → 지도 순서로 넘어간다)
  const out = new Map<number, PhotoRow>();
  if (!ids.length) return out;
  const rows = (await userDb.prepare(`SELECT * FROM building_photo WHERE is_primary=1 AND building_id IN (${ids.map(() => '?').join(',')})`).all(...ids));
  for (const r of rows) out.set(r.building_id, row(r));
  return out;
}

export interface NewPhoto {
  buildingId: number; bytes: Buffer; mime: string;
  shotDate: string | null; source: PhotoSource; sourceNote: string | null; isFront: boolean; uploader: string;
}
export function validatePhoto(p: Partial<NewPhoto>): string | null {
  if (!p.buildingId || !Number.isInteger(p.buildingId) || p.buildingId <= 0) return 'buildingId';
  if (!p.bytes || !p.bytes.length) return 'file';
  if (p.bytes.length > PHOTO_MAX_BYTES) return 'file_size';
  if (!p.mime || !PHOTO_TYPES[p.mime]) return 'file_type';
  if (p.source !== 'field' && p.source !== 'map_service') return 'source';
  if (p.shotDate != null && !/^\d{4}-\d{2}-\d{2}$/.test(p.shotDate)) return 'shotDate';
  if (!p.uploader || p.uploader.length > 40) return 'uploader';
  if (p.sourceNote != null && p.sourceNote.length > 80) return 'sourceNote';
  return null;
}

/** 원본을 저장하고 썸네일(정사각 160)과 상세용(16:9, 840)을 만든다. 첫 사진이면 대표로 */
export async function addPhoto(userDb: Db, p: NewPhoto): Promise<PhotoRow> {
  const sharp = require('sharp');
  mkdirSync(PHOTO_DIR, { recursive: true });
  const stamp = `${p.buildingId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const files = { orig: `${stamp}-orig.${PHOTO_TYPES[p.mime]}`, thumb: `${stamp}-160.webp`, detail: `${stamp}-840.webp` };
  const img = sharp(p.bytes).rotate();   // 사진의 회전 정보대로 세운다
  await img.clone().resize(PHOTO_SIZES.thumb, PHOTO_SIZES.thumb, { fit: 'cover' }).webp({ quality: 80 }).toFile(join(PHOTO_DIR, files.thumb));
  await img.clone().resize(PHOTO_SIZES.detailW, PHOTO_SIZES.detailH, { fit: 'cover' }).webp({ quality: 82 }).toFile(join(PHOTO_DIR, files.detail));
  writeFileSync(join(PHOTO_DIR, files.orig), p.bytes);
  const first = !(await userDb.prepare('SELECT 1 FROM building_photo WHERE building_id=?').get(p.buildingId));
  const r = (await userDb.prepare(`INSERT INTO building_photo(building_id, orig_file, thumb_file, detail_file, shot_date, source, source_note, is_front, is_primary, uploader, created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run(p.buildingId, files.orig, files.thumb, files.detail, p.shotDate, p.source, p.sourceNote, p.isFront ? 1 : 0, first ? 1 : 0, p.uploader, new Date().toISOString()));
  return row((await userDb.prepare('SELECT * FROM building_photo WHERE id=?').get(r.lastInsertRowid)));
}

export async function setPrimary(userDb: Db, id: number): Promise<boolean> {
  const p = (await userDb.prepare('SELECT building_id FROM building_photo WHERE id=?').get(id));
  if (!p) return false;
  await userDb.transaction(async (tx) => {
    await tx.prepare('UPDATE building_photo SET is_primary=0 WHERE building_id=?').run(p.building_id);
    await tx.prepare('UPDATE building_photo SET is_primary=1 WHERE id=?').run(id);
  });
  return true;
}

/** 지운 사진이 대표였으면 가장 최근 사진을 대표로 */
export async function deletePhoto(userDb: Db, id: number): Promise<boolean> {
  const p = (await userDb.prepare('SELECT * FROM building_photo WHERE id=?').get(id));
  if (!p) return false;
  (await userDb.prepare('DELETE FROM building_photo WHERE id=?').run(id));
  for (const f of [p.orig_file, p.thumb_file, p.detail_file]) {
    const path = join(PHOTO_DIR, f);
    try { if (existsSync(path)) unlinkSync(path); } catch { /* 파일이 잠겨 있으면(Windows, 동기화 중) 기록만 지우고 파일은 남긴다 */ }
  }
  if (p.is_primary) {
    const next = (await userDb.prepare('SELECT id FROM building_photo WHERE building_id=? ORDER BY id DESC LIMIT 1').get(p.building_id));
    if (next) (await userDb.prepare('UPDATE building_photo SET is_primary=1 WHERE id=?').run(next.id));
  }
  return true;
}

/** 사진 파일 이름: 우리가 만든 이름만 받는다 (경로 이동 차단) */
export const safePhotoFile = (name: string) => /^\d+-\d+-[a-z0-9]{1,8}-(orig|160|840)\.(jpg|png|webp)$/.test(name);
