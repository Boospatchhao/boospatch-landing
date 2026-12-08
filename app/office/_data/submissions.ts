/* ==========================================================================
   임대료 알려주기, 조사 요청 (기획서 3-5, 7-2). DB 핸들을 받는 함수 — 테스트는 임시 DB 를 넣는다.
     · 층과 월세는 필수. 숫자가 아니거나 0 이하면 받지 않는다
     · 제보는 화면에 바로 반영하지 않고 검수 대기(pending)로 저장한다
     · 조사 요청은 같은 기기에서 같은 동은 하루 한 번만 센다
     · 로그인 없이 받되 같은 기기의 연속 요청을 제한한다 (분당 5회)
   ========================================================================== */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Db } from './dbx';
import { LIMITS } from '../_lib/constants.ts';
import type { FloorBand } from '../_lib/types.ts';

const BANDS: FloorBand[] = ['B', '1', '2', '3+'];
const MAN = 10_000, EOK = 100_000_000;

export interface RentReportInput { floor?: unknown; deposit?: unknown; rent?: unknown; fee?: unknown; contractYm?: unknown }
export type Validated =
  | { ok: true; value: { band: FloorBand; deposit: number | null; rent: number; fee: number | null; contractYm: string | null } }
  | { ok: false; field: 'floor' | 'rent' | 'deposit' | 'fee' | 'contractYm' };

const positive = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const blank = (v: unknown) => v == null || v === '';

/** 입력 단위: 보증금 억, 월세·관리비 만. 저장은 원 */
export function validateRentReport(i: RentReportInput): Validated {
  if (typeof i.floor !== 'string' || !BANDS.includes(i.floor as FloorBand)) return { ok: false, field: 'floor' };
  const rent = positive(i.rent);
  if (rent == null || rent > 100_000) return { ok: false, field: 'rent' };
  let deposit: number | null = null;
  if (!blank(i.deposit)) {
    deposit = positive(i.deposit);
    if (deposit == null || deposit > 1000) return { ok: false, field: 'deposit' };
  }
  let fee: number | null = null;
  if (!blank(i.fee)) {
    fee = positive(i.fee);
    if (fee == null || fee > 100_000) return { ok: false, field: 'fee' };
  }
  let contractYm: string | null = null;
  if (!blank(i.contractYm)) {
    if (typeof i.contractYm !== 'string') return { ok: false, field: 'contractYm' };
    const m = /^(\d{2}|\d{4})\s*[년.\-/]\s*(\d{1,2})\s*월?$/.exec(i.contractYm.trim());
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return { ok: false, field: 'contractYm' };
    const y = m[1].length === 2 ? 2000 + Number(m[1]) : Number(m[1]);
    contractYm = `${y}-${String(Number(m[2])).padStart(2, '0')}`;
  }
  return {
    ok: true,
    value: {
      band: i.floor as FloorBand, deposit: deposit == null ? null : Math.round(deposit * EOK),
      rent: Math.round(rent * MAN), fee: fee == null ? null : Math.round(fee * MAN), contractYm,
    },
  };
}

export function cleanDeviceId(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
  return s.length >= 8 ? s : null;
}

/** 분당 요청 수 제한. 프로세스 메모리에 둔다 (기기 식별값 기준) */
const hits = new Map<string, number[]>();
export function rateLimited(deviceId: string, now: number = Date.now()): boolean {
  const recent = (hits.get(deviceId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= LIMITS.postPerMinute) { hits.set(deviceId, recent); return true; }
  recent.push(now);
  hits.set(deviceId, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60_000)) hits.delete(k);
  return false;
}
export const _resetRateLimit = () => hits.clear();

export async function insertRentReport(userDb: Db, buildingId: number, v: Extract<Validated, { ok: true }>['value'], deviceId: string, now: Date = new Date()): Promise<number> {
  const r = (await userDb.prepare(
    `INSERT INTO rent_report(building_id, floor_band, deposit, rent, fee, contract_ym, status, created_at, device_id)
     VALUES(?,?,?,?,?,?, 'pending', ?, ?)`,
  ).run(buildingId, v.band, v.deposit, v.rent, v.fee, v.contractYm, now.toISOString(), deviceId));
  return Number(r.lastInsertRowid);
}

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** (새로 세었는지, 그 동의 누적 요청 수) */
export async function requestSurvey(userDb: Db, dongCode: string, deviceId: string, now: Date = new Date()): Promise<{ counted: boolean; total: number }> {
  const r = (await userDb.prepare('INSERT OR IGNORE INTO survey_request(dong_code, requested_on, device_id) VALUES(?,?,?)').run(dongCode, day(now), deviceId));
  return { counted: r.changes > 0, total: (await surveyRequestCount(userDb, dongCode)) };
}
export async function surveyRequestCount(userDb: Db, dongCode: string): Promise<number> {
  return (await userDb.prepare('SELECT COUNT(*) n FROM survey_request WHERE dong_code=?').get(dongCode)).n;
}
