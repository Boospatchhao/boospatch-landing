import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { ADMIN_COOKIE, adminEnabled, ipAllowed, isAdmin } from '../../_data/adminAuth';
import { photoStoreReady } from '../../_data/photos';
import { FF_OFFICE_MAP } from '../../_lib/flags';
import PhotoAdmin from './PhotoAdmin';
import '../../office.css';

export const metadata: Metadata = { title: '건물 사진 관리 — 부스패치', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** 건물 사진 관리 (기획서 13-2). 관리자 토큰(INTERNAL_ADMIN_TOKEN)이 없으면 이 주소 자체가 없다.
    지도 서비스 화면을 자동으로 캡처하거나 수집하는 기능은 없다. 사람이 고른 이미지를 올리는 곳이다 */
export default async function PhotoAdminPage() {
  if (!FF_OFFICE_MAP || !adminEnabled() || !photoStoreReady()) notFound();   // 배포 환경에서는 사진 올리기를 숨긴다 (Storage 전환 전)
  if (!ipAllowed(await headers())) notFound();   // 허용된 접속 주소가 아니면 주소 자체가 없다
  const authed = isAdmin(await headers(), (await cookies()).get(ADMIN_COOKIE)?.value);
  return <PhotoAdmin authed={authed} />;
}
