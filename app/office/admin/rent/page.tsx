import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { ADMIN_COOKIE, adminEnabled, ipAllowed, isAdmin } from '../../_data/adminAuth';
import { FF_OFFICE_MAP } from '../../_lib/flags';
import RentAdmin from './RentAdmin';
import '../../office.css';

export const metadata: Metadata = { title: '임대료 관리 — 부스패치', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** 임대료 제보 검수 + 현장조사 입력 (다음 작업 [5]). 관리자 토큰(INTERNAL_ADMIN_TOKEN)이 없으면 이 주소 자체가 없다 */
export default async function RentAdminPage() {
  if (!FF_OFFICE_MAP || !adminEnabled()) notFound();
  if (!ipAllowed(await headers())) notFound();   // 허용된 접속 주소가 아니면 주소 자체가 없다
  const authed = isAdmin(await headers(), (await cookies()).get(ADMIN_COOKIE)?.value);
  return <RentAdmin authed={authed} />;
}
