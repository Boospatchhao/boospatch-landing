/* ==========================================================================
   오피스/건물 DB (server-only)
     · office.db      수집 결과. 런타임은 읽기 전용 (scripts/office 가 만든다)
     · office_user.db 사용자 제보, 조사 요청, 관리자가 올린 건물 사진. 여기만 쓴다
   기존 방식 그대로 better-sqlite3 로 로컬 파일을 연다 (lib/db/danji.ts, app/redev/_data/alerts.ts).
   ========================================================================== */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { backend, getPgDb, wrapSqlite, type Db } from './dbx';
import { PHOTO_DDL } from './photos';
import { RENT_SURVEY_DDL } from './rentAdmin';

/* eslint-disable @typescript-eslint/no-explicit-any */
const require = createRequire(import.meta.url);
const DIR = join(process.cwd(), 'data', 'office');

let _db: Db | null = null;
let _path = '';

/** 수집 DB. 파일이 없으면 null — 화면은 오류 상태를 보여준다.
 *  OFFICE_DB_BACKEND=supabase 면 Supabase 의 office 스키마를 읽는다 (dbx.ts). 기본은 로컬 SQLite */
export function getOfficeDb(): Db | null {
  // OFFICE_DB_FILE: 화면 상태 확인용 픽스처 DB 로 바꿔 끼울 때만 쓴다 (기본은 office.db). 픽스처는 언제나 로컬 파일
  if (backend() === 'pg' && !process.env.OFFICE_DB_FILE) return getPgDb();
  const path = join(DIR, process.env.OFFICE_DB_FILE || 'office.db');
  if (_db && _path === path) return _db;
  if (!existsSync(path)) return null;
  const Database = require('better-sqlite3');
  _db = wrapSqlite(new Database(path, { readonly: true, fileMustExist: true }));
  _path = path;
  return _db;
}

const USER_DDL = `
CREATE TABLE IF NOT EXISTS rent_report (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building_id INTEGER NOT NULL,
  floor_band TEXT NOT NULL,          -- B | 1 | 2 | 3+
  deposit INTEGER,                   -- 원
  rent INTEGER NOT NULL,             -- 원
  fee INTEGER,                       -- 원
  contract_ym TEXT,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending(대기) | applied(반영) | rejected(반려)
  created_at TEXT NOT NULL,
  device_id TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_rent_report_status ON rent_report(status, created_at);
CREATE TABLE IF NOT EXISTS survey_request (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dong_code TEXT NOT NULL,
  requested_on TEXT NOT NULL,        -- YYYY-MM-DD
  device_id TEXT NOT NULL,
  UNIQUE(dong_code, requested_on, device_id)
);
CREATE INDEX IF NOT EXISTS ix_survey_request_dong ON survey_request(dong_code);
`;

let _user: Db | null = null;
/** 사용자 제보·조사 요청·사진·현장조사. Supabase 를 쓰면 같은 office 스키마 안의 표 */
export function getUserDb(): Db {
  if (backend() === 'pg') return getPgDb();
  if (_user) return _user;
  const Database = require('better-sqlite3');
  mkdirSync(DIR, { recursive: true });
  const raw = new Database(join(DIR, 'office_user.db'));
  raw.pragma('journal_mode = WAL');
  raw.exec(USER_DDL);
  raw.exec(PHOTO_DDL);   // 건물 사진 (13-2)
  raw.exec(RENT_SURVEY_DDL);   // 현장조사·검수한 제보 (다음 작업 [5])
  _user = wrapSqlite(raw);
  return _user;
}
