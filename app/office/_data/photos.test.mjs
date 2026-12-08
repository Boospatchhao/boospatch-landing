/* 건물 사진 (기획서 13-2) — 관리자 업로드 구조. 임시 DB 로 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PHOTO_DDL, PHOTO_DIR, addPhoto, deletePhoto, listPhotos, primaryPhotos, safePhotoFile, setPrimary, validatePhoto } from './photos.ts';
import { wrapSqlite } from './dbx.ts';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const sharp = require('sharp');

test('입력 검사: 파일 형식·크기, 출처 구분, 날짜, 등록자', async () => {
  const ok = { buildingId: 1, bytes: Buffer.from('x'), mime: 'image/jpeg', shotDate: '2026-11-28', source: 'field', sourceNote: null, isFront: true, uploader: '하오' };
  assert.equal(validatePhoto(ok), null);
  assert.equal(validatePhoto({ ...ok, mime: 'image/gif' }), 'file_type');
  assert.equal(validatePhoto({ ...ok, source: 'naver' }), 'source');
  assert.equal(validatePhoto({ ...ok, shotDate: '11월 28일' }), 'shotDate');
  assert.equal(validatePhoto({ ...ok, uploader: '' }), 'uploader');
  assert.equal(validatePhoto({ ...ok, bytes: Buffer.alloc(16 * 1024 * 1024) }), 'file_size');
  assert.equal(safePhotoFile('12-1765000000000-ab12cd-160.webp'), true);
  assert.equal(safePhotoFile('../office.db'), false);
  assert.equal(safePhotoFile('12-1-a-160.webp/../../x'), false);
});

test('올리기: 썸네일 160 정사각, 상세 840×473(16:9), 첫 사진은 대표. 대표 바꾸기, 지우면 다음 사진이 대표', async () => {
  const db = new Database(':memory:');
  db.exec(PHOTO_DDL);
  const img = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: { r: 120, g: 140, b: 160 } } }).jpeg().toBuffer();
  const base = { buildingId: 999001, bytes: img, mime: 'image/jpeg', shotDate: '2026-11-28', source: 'field', sourceNote: null, isFront: true, uploader: '테스트' };
  const a = await addPhoto(db, base);
  const b = await addPhoto(db, { ...base, source: 'map_service', sourceNote: '지도 서비스', isFront: false });
  assert.equal(a.isPrimary, true); assert.equal(b.isPrimary, false);
  const file = (u) => join(PHOTO_DIR, u.split('/').pop());
  const t = await sharp(readFileSync(file(a.thumbUrl))).metadata(), d = await sharp(readFileSync(file(a.detailUrl))).metadata();
  assert.deepEqual([t.width, t.height], [160, 160]);
  assert.deepEqual([d.width, d.height], [840, 473]);
  assert.ok(existsSync(file(a.origUrl)));
  assert.equal((await setPrimary(wrapSqlite(db), b.id)), true);
  assert.equal((await primaryPhotos(db, [999001])).get(999001).id, b.id);
  assert.equal((await deletePhoto(db, b.id)), true);
  assert.equal((await primaryPhotos(db, [999001])).get(999001).id, a.id);
  assert.equal(existsSync(file(b.thumbUrl)), false);
  (await deletePhoto(db, a.id));
  assert.deepEqual((await listPhotos(db, 999001)), []);
});
