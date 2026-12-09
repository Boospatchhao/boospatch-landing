/* 서버가 새로 뜰 때 한 번 돈다 (Next.js instrumentation).
   오피스/건물: Supabase 를 읽을 때(OFFICE_DB_BACKEND=supabase) 켠 직후 첫 요청이 느리지 않게 미리 데워 둔다.
   1) DB 연결을 미리 맺고, 연결마다 화면이 쓰는 표를 한 번씩 조회한다 (2026-12-08 연결, 12-09 표 조회 추가)
      · 개수: OFFICE_PG_WARM (기본: 계속 떠 있는 서버는 연결 풀 전체, Vercel 은 2). 0 이면 하지 않는다
      · 5초 안에 안 되면 기다리지 않고 서버를 연다. 실패해도 서버는 뜬다 (요청 때 다시 맺는다)
   2) 서버가 열리면 자기 자신의 API 를 한 번씩 부른다 (경로마다 처음 불릴 때 코드를 읽어 들이는 시간을 미리 치른다)
      · 이 PC 처럼 한 프로세스가 계속 떠 있는 서버에서만 한다 (PORT 를 알 때). Vercel 은 함수마다 따로 떠서 하지 않는다 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.OFFICE_DB_BACKEND !== 'supabase') return;
  // 계속 떠 있는 서버는 풀 전체를 데운다. 일부만 데우면 켠 직후 동시 요청이 그 수를 넘는 순간 새 연결을 맺느라
  // 그 요청이 1초 넘게 걸린다 (2026-12-09 실측: 핀 1.4초, 요약 1.2초, 줄 선 시간 0). Vercel 은 함수마다 따로 떠서 2개만
  const max = Number(process.env.OFFICE_PG_POOL_MAX || 8);
  const want = Number(process.env.OFFICE_PG_WARM ?? (process.env.VERCEL ? 2 : max));
  const n = Math.min(Number.isFinite(want) ? want : 2, max);
  if (n <= 0) return;
  try {
    const { warmPg } = await import('./app/office/_data/dbx');
    await Promise.race([warmPg(n), new Promise((r) => setTimeout(r, 5000))]);
  } catch { /* 키가 없거나 접속이 안 되면 요청 때 오류로 드러난다 */ }
  const port = process.env.PORT;
  if (!port || process.env.VERCEL) return;
  const base = `http://127.0.0.1:${port}/api/office`;
  const bbox = '127.0253,37.4958,127.0363,37.5032';   // 첫 화면(강남역) 범위쯤
  const paths = [
    `/buildings/pins?bbox=${bbox}&z=17`, `/buildings?bbox=${bbox}`, '/buildings/count', '/buildings/count?kind=office',
    '/areas/summary?lat=37.4995&lng=127.0308&level=parcel', `/areas?level=dong&bbox=${bbox}`, '/areas?level=gu',
    '/buildings/1', '/buildings/1/area', '/search?q=%EC%97%AD%EC%82%BC',
  ];
  const hit = async (tries: number): Promise<void> => {
    try {
      await Promise.all(paths.map((p) => fetch(base + p, { signal: AbortSignal.timeout(8000) }).then((r) => r.arrayBuffer()).catch(() => {})));
      const ok = await fetch(base + paths[2], { signal: AbortSignal.timeout(8000) }).then((r) => r.ok).catch(() => false);
      if (!ok && tries > 0) setTimeout(() => { void hit(tries - 1); }, 500);
    } catch { /* 데우기는 실패해도 된다 */ }
  };
  setTimeout(() => { void hit(10); }, 200);   // 서버가 요청을 받기 시작한 뒤에
}
