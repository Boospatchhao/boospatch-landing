/* ==========================================================================
   건축물대장 조회 (서버 전용) — 분석기 주소 → 물건 매칭
   주소 → V-World 지오코더(PNU) → 건축HUB 표제부/전유부

   가드레일
     · PNU 키 파일 캐시 30일 — 같은 물건 재분석 시 재호출하지 않는다
     · 외부 호출 초당 2회 이하
     · 집합건물은 전유부 목록으로 호수 드롭다운 구성
     · 대지지분은 대지권 정보가 있을 때만. 없으면 null (추정으로 메꾸지 않는다)
   ========================================================================== */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { BLDRGST } from '../_lib/constants';

const CACHE_DIR = join(process.cwd(), '.cache', 'bldrgst');
const M2_PER_PY = 0.3025;

function envKey(name: string): string {
  const fromEnv = process.env[name];
  if (fromEnv) return fromEnv;
  try {
    const raw = readFileSync(join(process.cwd(), '.env.local'), 'utf8');
    for (const line of raw.split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#') || !t.includes('=')) continue;
      const i = t.indexOf('=');
      if (t.slice(0, i).trim() === name) return t.slice(i + 1).trim();
    }
  } catch { /* .env.local 없음 */ }
  return '';
}

/* ── 초당 2회 제한 ─────────────────────────────────────────────────── */
let lastCall = 0;
async function throttled(url: string): Promise<unknown> {
  const wait = Math.max(0, lastCall + BLDRGST.minIntervalMs - Date.now());
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

/* ── PNU 캐시 ──────────────────────────────────────────────────────── */
function cacheRead(pnu: string): BuildingInfo | null {
  try {
    const f = join(CACHE_DIR, `${pnu}.json`);
    if (!existsSync(f)) return null;
    const { at, data } = JSON.parse(readFileSync(f, 'utf8')) as { at: number; data: BuildingInfo };
    if (Date.now() - at > BLDRGST.cacheDays * 86_400_000) return null;
    return data;
  } catch { return null; }
}

function cacheWrite(pnu: string, data: BuildingInfo): void {
  try {
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(join(CACHE_DIR, `${pnu}.json`), JSON.stringify({ at: Date.now(), data }), 'utf8');
  } catch { /* 캐시 실패는 무시 — 조회 자체는 성공했다 */ }
}

export interface HoUnit {
  ho: string;
  /** 전용면적(평) */
  exclusive_py: number;
  /** 대지지분(평) — 대지권 정보가 없으면 null */
  land_share_py: number | null;
}

export interface BuildingInfo {
  pnu: string;
  jibun: string;
  /** [lat, lng] — 구역 폴리곤 판정에 쓴다 */
  point: [number, number];
  /** 다세대 · 연립 · 단독 등 */
  kind: string;
  approval_year: number | null;
  /** 표제부 대지면적(평) */
  plat_py: number | null;
  /** 집합건물이면 호수 목록 (드롭다운) */
  units: HoUnit[];
  /** 대지권 산출 근거가 없어 대지지분을 못 낸 경우 true */
  land_share_pending: boolean;
}

/* ── 주소 → PNU (V-World 지오코더가 level4LC 로 PNU 를 그대로 준다) ──── */
async function addressToPnu(address: string): Promise<{ pnu: string; jibun: string; point: [number, number] } | null> {
  const key = envKey('VWORLD_API_KEY');
  if (!key) return null;
  const url = 'https://api.vworld.kr/req/address?service=address&request=getcoord&version=2.0'
    + `&crs=epsg:4326&address=${encodeURIComponent(address)}&format=json&type=parcel&key=${key}`;
  try {
    const j = await throttled(url) as {
      response?: {
        status?: string;
        refined?: { structure?: Record<string, string> };
        result?: { point?: { x: string; y: string } };
      };
    };
    if (j.response?.status !== 'OK') return null;
    const st = j.response.refined?.structure ?? {};
    const pnu = st.level4LC ?? '';
    if (!/^\d{19}$/.test(pnu)) return null;
    const pt = j.response.result?.point;
    return {
      pnu,
      jibun: `${st.level4L ?? ''} ${st.level5 ?? ''}`.trim(),
      point: [Number(pt?.y ?? 0), Number(pt?.x ?? 0)],
    };
  } catch { return null; }
}

type Row = Record<string, string | number>;

async function hub(op: string, pnu: string): Promise<Row[]> {
  const key = envKey('BLDRGST_API_KEY');
  if (!key) return [];
  // platGbCd 를 넘기면 매칭이 깨진다(실측: 0건) — 넘기지 않는다
  const url = `https://apis.data.go.kr/1613000/BldRgstHubService/${op}?serviceKey=${key}`
    + `&sigunguCd=${pnu.slice(0, 5)}&bjdongCd=${pnu.slice(5, 10)}`
    + `&bun=${pnu.slice(11, 15)}&ji=${pnu.slice(15, 19)}`
    + `&numOfRows=${BLDRGST.maxRows}&pageNo=1&_type=json`;
  try {
    const j = await throttled(url) as { response?: { body?: { items?: unknown } } };
    const items = j.response?.body?.items;
    const item = (items && typeof items === 'object' && 'item' in items)
      ? (items as { item: unknown }).item : items;
    if (!item) return [];
    return (Array.isArray(item) ? item : [item]) as Row[];
  } catch { return []; }
}

const num = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export async function lookupBuilding(address: string): Promise<BuildingInfo | null> {
  const geo = await addressToPnu(address);
  if (!geo) return null;

  const cached = cacheRead(geo.pnu);
  if (cached) return cached;

  const titles = await hub('getBrTitleInfo', geo.pnu);
  if (!titles.length) return null;

  // 주건축물 표제부 우선
  const t = titles.find((r) => String(r.mainAtchGbCdNm ?? '').includes('주건축물')) ?? titles[0];
  const platM2 = num(t.platArea);
  const useApr = String(t.useAprDay ?? '');
  const kindRaw = String(t.etcPurps ?? t.mainPurpsCdNm ?? '').trim();
  const kind = /다세대/.test(kindRaw) ? '다세대'
    : /연립/.test(kindRaw) ? '연립'
    : /단독|다가구/.test(kindRaw) ? '단독'
    : String(t.mainPurpsCdNm ?? '기타');

  const expos = await hub('getBrExposPubuseAreaInfo', geo.pnu);
  const exclusive = expos.filter((r) => String(r.exposPubuseGbCdNm ?? '') === '전유'
    && String(r.mainAtchGbCdNm ?? '').includes('주건축물'));

  // 호별 전유면적 합계
  const byHo = new Map<string, number>();
  for (const r of exclusive) {
    const ho = String(r.hoNm ?? '').trim();
    const a = num(r.area);
    if (!ho || a === null) continue;
    byHo.set(ho, (byHo.get(ho) ?? 0) + a);
  }
  const totalExclusive = [...byHo.values()].reduce((s, v) => s + v, 0);

  /*
   * 건축물대장에는 대지권비율 필드가 없다(등기 사항). 집합건물법 제12조가
   * 규약이 없으면 전유부분 면적 비율을 대지권비율로 정하고 있어 그 비율을 쓴다.
   * 표제부 대지면적이나 전유부가 없으면 산출하지 않고 null 로 둔다.
   */
  const canShare = platM2 !== null && totalExclusive > 0;
  const units: HoUnit[] = [...byHo.entries()]
    .sort((a, b) => a[0].localeCompare(b[0], 'ko'))
    .map(([ho, area]) => ({
      ho,
      exclusive_py: Math.round(area * M2_PER_PY * 10) / 10,
      land_share_py: canShare
        ? Math.round(platM2! * (area / totalExclusive) * M2_PER_PY * 10) / 10
        : null,
    }));

  const info: BuildingInfo = {
    pnu: geo.pnu,
    jibun: geo.jibun,
    point: geo.point,
    kind,
    approval_year: /^\d{4}/.test(useApr) ? Number(useApr.slice(0, 4)) : null,
    plat_py: platM2 === null ? null : Math.round(platM2 * M2_PER_PY * 10) / 10,
    units,
    land_share_pending: units.length > 0 && !canShare,
  };
  cacheWrite(geo.pnu, info);
  return info;
}
