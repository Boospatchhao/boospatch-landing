/* ==========================================================================
   배포 DB 설정 (server-only) — 스키마 이름과 접속 정보는 여기 한 곳에서만 읽는다 (2026-12-08 대표 지시)
   · 나중에 부스패치 계정과 연결하거나 회사 프로젝트로 옮길 때는 환경변수만 바꾼다
   · 수집 쪽 짝: scripts/office/deploy/_config.py (같은 환경변수 이름)
   · 값은 서버에서만 읽는다. NEXT_PUBLIC_ 변수로 만들지 않고, 로그나 응답에 넣지 않는다
   ========================================================================== */

const SCHEMA_RE = /^[a-z][a-z0-9_]{0,30}$/;
const RESERVED = new Set(['public', 'auth', 'storage', 'extensions']);

export interface RemoteConfig {
  schema: string;          // OFFICE_DB_SCHEMA (기본 office)
  dbUrl: string;           // SUPABASE_DB_URL
  supabaseUrl: string;     // SUPABASE_URL
  serviceRoleKey: string;  // SUPABASE_SERVICE_ROLE_KEY
  photoBucket: string;     // OFFICE_PHOTO_BUCKET (기본 office-photos)
  sslVerify: boolean;      // 서버 인증서 검증 (기본 켬). OFFICE_PG_SSL=no-verify 일 때만 끈다 (문제를 가를 때만)
}

/** 원격 DB 에 붙을 수 있는지 (접속 주소가 있는지). Storage 키 둘은 사진을 옮길 때만 필요하다 */
export const remoteEnabled = (): boolean => !!process.env.SUPABASE_DB_URL;

export function remoteConfig(): RemoteConfig {
  const schema = process.env.OFFICE_DB_SCHEMA || 'office';
  if (!SCHEMA_RE.test(schema) || RESERVED.has(schema)) throw new Error('OFFICE_DB_SCHEMA 값이 맞지 않아요');
  const need = (name: string): string => {
    const v = process.env[name];
    if (!v) throw new Error(`${name} 가 없어요`);   // 이름만 알린다. 값은 어디에도 남기지 않는다
    return v;
  };
  return {
    schema,
    dbUrl: need('SUPABASE_DB_URL'),
    // 아래 둘은 사진을 Storage 로 옮길 때만 쓴다 (아직 쓰는 코드가 없다). 조회·제보 저장에는 필요 없어서 없어도 멈추지 않는다.
    // 쓰지 않는 서버 전용 키는 배포 환경에 넣지 않는다 (2026-12-08 대표 결정)
    supabaseUrl: process.env.SUPABASE_URL ?? '',
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
    photoBucket: process.env.OFFICE_PHOTO_BUCKET || 'office-photos',
    sslVerify: process.env.OFFICE_PG_SSL !== 'no-verify',
  };
}
