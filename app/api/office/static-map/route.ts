import { NextResponse } from 'next/server';
import { KINDS, type Kind } from '@/app/office/_lib/constants';
import { FF_OFFICE_MAP } from '@/app/office/_lib/flags';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 건물 사진 자리의 정적 지도 (네이버 Maps Static Map). 키는 서버에만 있다.
    받은 그림은 그대로 넘겨주기만 하고 서버에 저장하지 않는다 (브라우저에만 캐시) */
const MARKER: Record<Kind, string> = { nls: '0x059669', office: '0x2563EB', mixed: '0xD97706', land: '0xE11D48', other: '0x475569' };   // {c}-600
const HOST = 'https://maps.apigw.ntruss.com/map-static/v2/raster';

export async function GET(req: Request) {
  if (!FF_OFFICE_MAP) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  const id = process.env.NAVER_MAP_STATIC_KEY_ID, key = process.env.NAVER_MAP_STATIC_KEY;
  if (!id || !key) return NextResponse.json({ error: 'no_key' }, { status: 503 });
  const sp = new URL(req.url).searchParams;
  const lat = Number(sp.get('lat')), lng = Number(sp.get('lng'));
  const kind = (sp.get('kind') ?? 'nls') as Kind;
  const size = Math.min(160, Math.max(48, Number(sp.get('s')) || 128));
  // 서울 근처만 (다른 용도로 쓰이지 않게)
  if (!(lat > 37.3 && lat < 37.8 && lng > 126.7 && lng < 127.3) || !KINDS.includes(kind)) return NextResponse.json({ error: 'bad' }, { status: 400 });
  const pos = `${lng.toFixed(5)} ${lat.toFixed(5)}`;
  const qs = new URLSearchParams({ w: String(size), h: String(size), scale: '2', level: size >= 128 ? '18' : '17', format: 'png', lang: 'ko', center: `${lng.toFixed(5)},${lat.toFixed(5)}`,
    markers: `type:d|size:tiny|color:${MARKER[kind]}|pos:${pos}` });
  const r = await fetch(`${HOST}?${qs}`, { headers: { 'X-NCP-APIGW-API-KEY-ID': id, 'X-NCP-APIGW-API-KEY': key }, cache: 'no-store', signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!r || !r.ok) return NextResponse.json({ error: 'upstream' }, { status: 502 });
  return new NextResponse(r.body, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=604800' } });
}
