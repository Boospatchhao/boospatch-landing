/* ==========================================================================
   임대료 제보 검수 + 현장조사 입력 (기획서 5장 rent_survey / rent_report, 다음 작업 [5])
     · 현장조사와 검수한 제보는 office_user.db 의 rent_survey 에 한 건이 한 행으로 쌓인다
       (office.db 는 런타임 읽기 전용이라 여기 둔다. 상세 화면은 두 DB 의 rent_survey 를 합쳐 쓴다)
     · 제보(rent_report)는 면적이 없어서 평당 월세를 낼 수 없다. 검수할 때 관리자가 전용면적을 넣어야 반영된다
     · 평당 월세 = 월세 ÷ (전용면적 ㎡ ÷ 3.3058). 관리비는 넣지 않는다
     · 반영(applied) / 반려(rejected) 는 되돌리지 않는다. 잘못 반영했으면 조사 목록에서 그 행을 지운다
   DB 핸들을 받는 함수 — 테스트는 임시 DB 를 넣는다.
   ========================================================================== */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Db } from './dbx';
import type { FloorBand } from '../_lib/types.ts';

export const RENT_SURVEY_DDL = `
CREATE TABLE IF NOT EXISTS rent_survey (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  building_id INTEGER NOT NULL,
  lat REAL NOT NULL, lng REAL NOT NULL,     -- 주변 조사 찾기용 (건물 좌표를 넣을 때 복사)
  floor_band TEXT NOT NULL,                 -- B | 1 | 2 | 3+
  area REAL NOT NULL,                       -- 전용면적 ㎡
  deposit INTEGER, rent INTEGER NOT NULL, fee INTEGER,   -- 원
  rent_ppy INTEGER NOT NULL,                -- 평당 월세 (원)
  basis TEXT NOT NULL,                      -- contract(실계약) | asking(호가)
  survey_date TEXT NOT NULL,                -- YYYY-MM-DD
  method TEXT NOT NULL,                     -- 현장 방문 | 중개사 확인 | 임차인 확인 | 사용자 제보
  contract_ym TEXT,                         -- YYYY-MM
  report_id INTEGER,                        -- 제보에서 왔으면 rent_report.id
  surveyor TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_rent_survey_building ON rent_survey(building_id);
CREATE INDEX IF NOT EXISTS ix_rent_survey_latlng ON rent_survey(lat, lng);
`;

export const BANDS: FloorBand[] = ['B', '1', '2', '3+'];
export const METHODS = ['현장 방문', '중개사 확인', '임차인 확인'] as const;
export const REPORT_METHOD = '사용자 제보';
const PY = 3.3058;
const MAN = 10_000;

export interface SurveyInput {
  buildingId?: unknown; band?: unknown; area?: unknown; deposit?: unknown; rent?: unknown; fee?: unknown;
  basis?: unknown; surveyDate?: unknown; method?: unknown; contractYm?: unknown; surveyor?: unknown;
}
export interface SurveyValue {
  buildingId: number; band: FloorBand; area: number; deposit: number | null; rent: number; fee: number | null;
  basis: 'contract' | 'asking'; surveyDate: string; method: string; contractYm: string | null; surveyor: string;
}
type Field = keyof SurveyInput;
export type SurveyValidated = { ok: true; value: SurveyValue } | { ok: false; field: Field };

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v.replace(/,/g, '')) : v;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
};
const blank = (v: unknown) => v == null || (typeof v === 'string' && v.trim() === '');
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** 입력 단위: 면적 ㎡, 보증금 만, 월세·관리비 만. 저장은 원 */
export function validateSurvey(i: SurveyInput, opts: { fromReport?: boolean; today?: Date } = {}): SurveyValidated {
  const buildingId = Number(i.buildingId);
  if (!Number.isInteger(buildingId) || buildingId <= 0) return { ok: false, field: 'buildingId' };
  if (typeof i.band !== 'string' || !BANDS.includes(i.band as FloorBand)) return { ok: false, field: 'band' };
  const area = num(i.area);
  if (area == null || area < 3 || area > 20_000) return { ok: false, field: 'area' };
  const rent = num(i.rent);
  if (rent == null || rent > 100_000) return { ok: false, field: 'rent' };
  let deposit: number | null = null;
  if (!blank(i.deposit)) { deposit = num(i.deposit); if (deposit == null || deposit > 1_000_000) return { ok: false, field: 'deposit' }; }
  let fee: number | null = null;
  if (!blank(i.fee)) { fee = num(i.fee); if (fee == null || fee > 100_000) return { ok: false, field: 'fee' }; }
  if (i.basis !== 'contract' && i.basis !== 'asking') return { ok: false, field: 'basis' };
  const today = opts.today ?? new Date();
  if (typeof i.surveyDate !== 'string' || !isDate(i.surveyDate) || Date.parse(i.surveyDate) > today.getTime() + 86_400_000) {
    return { ok: false, field: 'surveyDate' };
  }
  const method = String(i.method ?? '');
  if (!(METHODS as readonly string[]).includes(method) && !(opts.fromReport && method === REPORT_METHOD)) return { ok: false, field: 'method' };
  let contractYm: string | null = null;
  if (!blank(i.contractYm)) {
    if (typeof i.contractYm !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(i.contractYm)) return { ok: false, field: 'contractYm' };
    contractYm = i.contractYm;
  }
  const surveyor = typeof i.surveyor === 'string' ? i.surveyor.trim().slice(0, 40) : '';
  if (!surveyor) return { ok: false, field: 'surveyor' };
  return {
    ok: true,
    value: {
      buildingId, band: i.band as FloorBand, area: Math.round(area * 100) / 100,
      deposit: deposit == null ? null : Math.round(deposit * MAN), rent: Math.round(rent * MAN), fee: fee == null ? null : Math.round(fee * MAN),
      basis: i.basis, surveyDate: i.surveyDate, method, contractYm, surveyor,
    },
  };
}

export const rentPpy = (rentWon: number, areaM2: number) => Math.round(rentWon / (areaM2 / PY));

export async function addSurvey(userDb: Db, v: SurveyValue, at: { lat: number; lng: number }, reportId: number | null = null, now = new Date()): Promise<number> {
  const r = (await userDb.prepare(
    `INSERT INTO rent_survey(building_id, lat, lng, floor_band, area, deposit, rent, fee, rent_ppy, basis, survey_date, method, contract_ym, report_id, surveyor, created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(v.buildingId, at.lat, at.lng, v.band, v.area, v.deposit, v.rent, v.fee, rentPpy(v.rent, v.area), v.basis, v.surveyDate, v.method,
    v.contractYm, reportId, v.surveyor, now.toISOString()));
  return Number(r.lastInsertRowid);
}

export async function deleteSurvey(userDb: Db, id: number): Promise<boolean> {
  return (await userDb.prepare('DELETE FROM rent_survey WHERE id=?').run(id)).changes > 0;
}

export async function listSurveys(userDb: Db, opts: { buildingId?: number; limit?: number } = {}): Promise<any[]> {
  const lim = Math.min(opts.limit ?? 50, 200);
  return opts.buildingId
    ? (await userDb.prepare('SELECT * FROM rent_survey WHERE building_id=? ORDER BY survey_date DESC, id DESC LIMIT ?').all(opts.buildingId, lim))
    : (await userDb.prepare('SELECT * FROM rent_survey ORDER BY id DESC LIMIT ?').all(lim));
}

/** 상세 화면용: 건물 하나 또는 상자 안 조사 (office.db 의 rent_survey 와 같은 열 이름) */
export async function userSurveysOf(userDb: Db, buildingId: number): Promise<any[]> {
  return (await userDb.prepare('SELECT * FROM rent_survey WHERE building_id=?').all(buildingId));
}
export async function userSurveysIn(userDb: Db, box: { swLat: number; swLng: number; neLat: number; neLng: number }): Promise<any[]> {
  return (await userDb.prepare('SELECT * FROM rent_survey WHERE lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?').all(box.swLat, box.neLat, box.swLng, box.neLng));
}
/** queryDetail 의 opts.userSurveys 로 넘길 묶음 */
export const userSurveySource = (userDb: Db) => ({
  of: async (id: number) => (await userSurveysOf(userDb, id)),
  near: async (box: { swLat: number; swLng: number; neLat: number; neLng: number }) => (await userSurveysIn(userDb, box)),
});

export async function listReports(userDb: Db, status: 'pending' | 'applied' | 'rejected' = 'pending', limit = 100): Promise<any[]> {
  return (await userDb.prepare('SELECT * FROM rent_report WHERE status=? ORDER BY created_at DESC LIMIT ?').all(status, Math.min(limit, 500)));
}
export async function reportCounts(userDb: Db): Promise<Record<string, number>> {
  const out: Record<string, number> = { pending: 0, applied: 0, rejected: 0 };
  for (const r of (await userDb.prepare('SELECT status, COUNT(*) n FROM rent_report GROUP BY status').all())) out[r.status] = r.n;
  return out;
}

/** 제보 반영: 관리자가 넣은 전용면적·구분·조사일로 rent_survey 한 행을 만들고 제보를 applied 로. 대기 중인 제보만 */
export async function applyReport(
  userDb: Db, reportId: number,
  extra: { area?: unknown; basis?: unknown; surveyDate?: unknown; surveyor?: unknown },
  at: { lat: number; lng: number }, now = new Date(),
): Promise<{ ok: true; surveyId: number } | { ok: false; field: Field | 'report' }> {
  const rep = (await userDb.prepare("SELECT * FROM rent_report WHERE id=? AND status='pending'").get(reportId));
  if (!rep) return { ok: false, field: 'report' };
  const v = validateSurvey({
    buildingId: rep.building_id, band: rep.floor_band, area: extra.area,
    deposit: rep.deposit == null ? null : rep.deposit / MAN, rent: rep.rent / MAN, fee: rep.fee == null ? null : rep.fee / MAN,
    basis: extra.basis, surveyDate: extra.surveyDate, method: REPORT_METHOD, contractYm: rep.contract_ym, surveyor: extra.surveyor,
  }, { fromReport: true, today: now });
  if (!v.ok) return v;
  const surveyId = await userDb.transaction(async (tx) => {
    const id = await addSurvey(tx, v.value, at, reportId, now);
    await tx.prepare("UPDATE rent_report SET status='applied' WHERE id=?").run(reportId);
    return id;
  });
  return { ok: true, surveyId };
}

export async function rejectReport(userDb: Db, reportId: number): Promise<boolean> {
  return (await userDb.prepare("UPDATE rent_report SET status='rejected' WHERE id=? AND status='pending'").run(reportId)).changes > 0;
}
