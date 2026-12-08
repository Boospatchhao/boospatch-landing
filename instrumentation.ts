/* 서버가 새로 뜰 때 한 번 돈다 (Next.js instrumentation).
   오피스/건물: Supabase 를 읽을 때(OFFICE_DB_BACKEND=supabase) DB 연결을 미리 맺어 둔다 (2026-12-08 대표 결정).
   켠 직후 요청이 한꺼번에 몰리면 연결 맺기가 겹쳐 핀 응답이 2초를 넘던 것을 줄인다.
   · 개수: OFFICE_PG_WARM (기본 2, 연결 풀 크기를 넘지 않는다). 0 이면 하지 않는다
   · 3초 안에 안 되면 기다리지 않고 서버를 연다. 실패해도 서버는 뜬다 (요청 때 다시 맺는다) */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.OFFICE_DB_BACKEND !== 'supabase') return;
  const want = Number(process.env.OFFICE_PG_WARM ?? 2);
  const n = Math.min(Number.isFinite(want) ? want : 2, Number(process.env.OFFICE_PG_POOL_MAX || 8));
  if (n <= 0) return;
  try {
    const { warmPg } = await import('./app/office/_data/dbx');
    await Promise.race([warmPg(n), new Promise((r) => setTimeout(r, 3000))]);
  } catch { /* 키가 없거나 접속이 안 되면 요청 때 오류로 드러난다 */ }
}
