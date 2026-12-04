/* 메뉴 노출 플래그 (기존 app/redev/_lib/flags.ts 와 같은 방식).
   off → /office 와 /api/office 전체 404, 랜딩 헤더의 링크 숨김.
   NEXT_PUBLIC_* 는 빌드 타임 치환이라 리터럴 접근이 필요하다. */
const on = (v: string | undefined) => v === 'true' || v === '1';

export const FF_OFFICE_MAP = on(process.env.NEXT_PUBLIC_FF_OFFICE_MAP);
