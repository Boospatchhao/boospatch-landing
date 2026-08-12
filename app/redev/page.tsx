import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FF_REDEV_MAP } from './_lib/flags';
import RedevApp from './_components/RedevApp';
import './redev.css';

export const metadata: Metadata = {
  title: '재개발·재건축 지도 — 부스패치',
  description: '서울 재개발·재건축·모아타운·지역주택 정비구역의 진행단계와 실거래를 지도 한 장으로.',
};

export default function RedevPage() {
  // 플래그 off → /redev 전체 404
  if (!FF_REDEV_MAP) notFound();
  return <RedevApp />;
}
