import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import OfficeApp from '../_components/OfficeApp';
import { FF_OFFICE_MAP } from '../_lib/flags';
import '../office.css';

export const metadata: Metadata = {
  title: '오피스/건물 — 부스패치',
  description: '서울 상업용 건물의 실거래가, 추정가, 임대료를 지도에서 봐요.',
};

/**
 * 오피스/건물 지도.
 *   /office              지도 + 목록
 *   /office?필터 쿼리     필터가 적용된 지도
 *   /office/b/{건물 id}   지도 + 건물 상세
 * 두 경로가 같은 페이지라 건물을 열고 닫아도 지도가 다시 그려지지 않는다.
 */
export default async function OfficePage({ params, searchParams }: {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!FF_OFFICE_MAP) notFound();
  const { slug = [] } = await params;
  const ok = slug.length === 0 || (slug.length === 2 && slug[0] === 'b' && /^\d+$/.test(slug[1]));
  if (!ok) notFound();
  // 주소의 쿼리(지도 위치, 필터)를 첫 화면부터 쓴다. 서버와 브라우저가 같은 값으로 그려야 한다
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) if (typeof v === 'string') sp.set(k, v);
  const q = sp.toString();
  return <OfficeApp initialPath={`/office${slug.length ? `/${slug.join('/')}` : ''}${q ? `?${q}` : ''}`} />;
}
