import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "부스패치 — 지금 시장, 어디가 뜨겁고 왜 뜨거운가",
  description: "전국 부동산 온도를 지도 한 장으로. 시황·리딩단지·급지표·평형갭·거래량·실거래·청약·단지비교 무료 시장 데이터.",
};

// Next.js 15+ — viewport는 별도 export
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // 랜딩 v2: 각 페이지(LandingApp 등)가 자체 헤더/네비를 렌더 → 전역 크롬 제거
  return (
    <html lang="ko" className="h-full scroll-smooth">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
