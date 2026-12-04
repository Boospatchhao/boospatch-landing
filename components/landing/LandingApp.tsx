"use client";

import { lazy, Suspense } from "react";
import Link from "next/link";
import { LandingProvider, useLanding, type TabKey } from "./LandingContext";
import RegionModal from "./RegionModal";
import { FF_REDEV_MAP } from "@/app/redev/_lib/flags";
import { FF_OFFICE_MAP } from "@/app/office/_lib/flags";

const MarketTab = lazy(() => import("./tabs/MarketTab"));
const LeadingTab = lazy(() => import("./tabs/LeadingTab"));
const GradeTab = lazy(() => import("./tabs/GradeTab"));
const GapTab = lazy(() => import("./tabs/GapTab"));
const VolumeTab = lazy(() => import("./tabs/VolumeTab"));
const DailyTab = lazy(() => import("./tabs/DailyTab"));
const SubscriptionTab = lazy(() => import("./tabs/SubscriptionTab"));
const CompareTab = lazy(() => import("./tabs/CompareTab"));

const NAV: { chapter: string; tabs: { key: TabKey; label: string }[] }[] = [
  { chapter: "시장 읽기", tabs: [{ key: "market", label: "시황" }] },
  { chapter: "구조 파악", tabs: [{ key: "leading", label: "리딩단지" }, { key: "grade", label: "급지표" }] },
  { chapter: "기회 포착", tabs: [{ key: "gap", label: "평형갭" }, { key: "volume", label: "거래량" }, { key: "daily", label: "실거래 분석" }] },
  { chapter: "의사결정", tabs: [{ key: "subscription", label: "청약 분석" }, { key: "compare", label: "단지 비교" }] },
];

const tabBase: React.CSSProperties = { background: "none", border: "none", padding: "7px 13px", borderRadius: 8, fontSize: 14, fontWeight: 500, color: "#63666c", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", cursor: "pointer" };
const tabOn: React.CSSProperties = { ...tabBase, background: "#e7f8f4", fontWeight: 700, color: "#18997d" };

function Header() {
  const { state, selectTab } = useLanding();
  return (
    <div style={{ position: "sticky", top: 0, zIndex: 100, background: "rgba(255,255,255,0.94)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)", borderBottom: "1px solid #e4e6ea" }}>
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "0 16px", height: 56, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
        <button onClick={() => { selectTab("market"); if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" }); }} style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0, background: "none", border: "none", cursor: "pointer", padding: 0 }} aria-label="부스패치 홈">
          <svg width="96" height="24" viewBox="0 0 120 30" fill="none" aria-hidden="true">
            <path d="M7.58266 9.90102C7.24069 9.90102 5.62207 9.96817 4.25422 11.1768V3.58936H0.264648V23.4644H4.25422V22.2334C5.43969 23.2406 6.85313 23.5091 7.55986 23.5091C11.3898 23.5091 14.1483 20.6443 14.1483 16.7051C14.1483 12.7659 11.3898 9.87864 7.58266 9.87864V9.90102ZM7.30908 13.3031C9.0645 13.3031 10.1816 14.646 10.1816 16.7946C10.1816 18.9433 9.08729 20.2862 7.30908 20.2862C5.53088 20.2862 4.25422 18.7866 4.25422 16.7946C4.25422 14.8026 5.59927 13.3031 7.30908 13.3031Z" fill="#000" />
            <path d="M50.8096 14.9817L50.6044 14.9146C49.5557 14.5565 48.735 14.2655 48.735 13.8626C48.735 13.2583 49.5557 13.1688 50.0344 13.1688C50.878 13.1688 51.4479 13.6164 51.7671 14.5117L51.8355 14.7355L55.1183 13.5045L55.0499 13.3031C54.3204 10.9082 51.9266 9.81152 50.0116 9.81152C46.8428 9.81152 44.7226 11.423 44.7226 13.8402C44.7226 16.5261 47.4355 17.4885 49.2821 18.1376L49.4645 18.2047C50.4904 18.5852 51.3795 18.8985 51.3795 19.3238C51.3795 19.8609 50.764 20.1743 49.7381 20.1743C49.0314 20.1743 47.8003 19.6147 47.3443 18.3837L47.2531 18.1376L44.1299 19.8609L44.2211 20.04C45.1102 22.0096 47.4811 23.5092 49.7381 23.5092C53.1349 23.5092 55.3235 21.8305 55.3235 19.2343C55.3235 16.638 52.5878 15.6084 50.764 14.9593L50.8096 14.9817Z" fill="#000" />
            <path d="M63.8724 9.90088C63.2568 9.90088 61.7294 10.2142 60.5667 11.1766V9.92326H56.5771V29.0821H60.5667V22.2332C61.7066 23.218 63.1884 23.509 63.8724 23.509C67.7479 23.509 70.438 20.7113 70.438 16.7049C70.438 12.6986 67.7251 9.90088 63.8724 9.90088ZM63.6216 13.191C65.377 13.191 66.4485 14.5339 66.4485 16.7049C66.4485 18.876 65.3542 20.1741 63.6216 20.1741C61.889 20.1741 60.5667 18.6522 60.5667 16.7049C60.5667 14.7577 61.9118 13.191 63.6216 13.191Z" fill="#000" />
            <path d="M80.6744 11.1763C79.7625 10.4153 78.5998 9.96769 77.3915 9.96769C73.5387 9.96769 70.8486 12.743 70.8486 16.7494C70.8486 20.7557 73.6071 23.5534 77.3915 23.5534C78.5998 23.5534 79.7625 23.1282 80.6744 22.3672V23.4639H84.6639V9.94531H80.6744V11.1763ZM77.6651 20.2186C75.9097 20.2186 74.8382 18.8756 74.8382 16.7494C74.8382 14.6231 75.9325 13.2578 77.6651 13.2578C79.3977 13.2578 80.6744 14.7574 80.6972 16.727C80.6744 18.719 79.3749 20.2186 77.6651 20.2186Z" fill="#000" />
            <path d="M94.8773 9.90061H91.7312V5.26758H87.7644V9.90061H85.1655V13.325H87.7644V23.464H91.7312V13.325H94.8773V9.90061Z" fill="#000" />
            <path d="M101.42 13.6387C102.241 13.6387 103.221 14.1087 103.905 14.825L104.065 15.004L106.732 12.2958L106.595 12.1391C105.319 10.7738 103.358 9.92334 101.511 9.92334C97.4078 9.92334 94.5581 12.7211 94.5581 16.7274C94.5581 20.7337 97.4762 23.5315 101.511 23.5315C103.312 23.5315 105.455 22.5914 106.595 21.3157L106.732 21.159L104.065 18.4284L103.905 18.6075C103.244 19.3237 102.241 19.8161 101.42 19.8161C99.642 19.8161 98.5249 18.6299 98.5249 16.7274C98.5249 14.825 99.642 13.6387 101.42 13.6387Z" fill="#000" />
            <path d="M113.89 9.72156C113.138 9.72156 112.067 10.0349 111.178 10.7511V3.61133H107.188V23.0835H111.178V16.3018C111.178 14.4441 112.317 13.0788 113.89 13.0788C115.213 13.0788 115.988 14.2203 115.988 16.1675V23.0835H120V15.7423C120 12.2507 117.424 9.72156 113.89 9.72156Z" fill="#000" />
            <path d="M42.1385 12.0818C41.7452 12.0818 41.352 11.9852 41.0079 11.8163L29.3831 5.85659L17.7583 11.8163C17.4142 11.9852 17.021 12.0818 16.6278 12.0818C15.6939 12.0818 14.8583 11.5751 14.4405 10.7788C14.1455 10.1997 14.0718 9.54826 14.2684 8.92091C14.465 8.29357 14.9074 7.78687 15.4727 7.49733L28.2034 0.934359C28.5475 0.76546 28.9407 0.668945 29.3585 0.668945C29.7764 0.668945 30.145 0.76546 30.5137 0.934359L43.2936 7.49733C43.8834 7.78687 44.3012 8.29357 44.4978 8.92091C44.6944 9.54826 44.6453 10.1997 44.3258 10.7788C43.908 11.5751 43.0478 12.0818 42.1385 12.0818Z" fill="#11B491" />
            <path d="M21.8873 23.3022C17.7339 23.3022 14.7109 20.2379 14.7109 16.0396C14.7109 11.8412 17.6601 8.77686 21.8873 8.77686C26.1145 8.77686 29.0638 11.7688 29.0638 16.0396C29.0638 20.3103 26.0408 23.3022 21.8873 23.3022ZM21.8873 12.9028C20.3882 12.9028 19.5034 14.0851 19.5034 16.0396C19.5034 17.994 20.3636 19.1763 21.8873 19.1763C23.4111 19.1763 24.2713 17.994 24.2713 16.0396C24.2713 14.0851 23.3865 12.9028 21.8873 12.9028Z" fill="#000" />
            <path d="M36.8053 23.3022C32.6518 23.3022 29.6289 20.2379 29.6289 16.0396C29.6289 11.8412 32.5781 8.77686 36.8053 8.77686C41.0325 8.77686 43.9817 11.7688 43.9817 16.0396C43.9817 20.3103 40.9588 23.3022 36.8053 23.3022ZM36.8053 12.9028C35.3061 12.9028 34.4214 14.0851 34.4214 16.0396C34.4214 17.994 35.2816 19.1763 36.8053 19.1763C38.3291 19.1763 39.2138 17.994 39.2138 16.0396C39.2138 14.0851 38.3291 12.9028 36.8053 12.9028Z" fill="#000" />
            <path d="M25.7212 13.8917C27.9823 12.637 30.7348 12.637 32.9959 13.8917" stroke="#000" strokeWidth="2.90164" strokeMiterlimit="10" />
          </svg>
        </button>
        <div className="bp-hide-m" style={{ display: "flex", alignItems: "center", gap: 12, color: "#7e8186", fontSize: 12, fontWeight: 500 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 6, height: 6, borderRadius: 999, background: "#06b281" }} />무료 시장 데이터</span>
          <span style={{ color: "#e4e6ea" }}>|</span>
          <span className="num">업데이트 07.12 09시</span>
        </div>
      </div>
      <div className="hscroll" style={{ maxWidth: 1200, margin: "0 auto", padding: "0 12px" }}>
        <div style={{ display: "flex", alignItems: "stretch", gap: 0, padding: "0 0 8px", width: "max-content" }}>
          {NAV.map((g, gi) => (
            <div key={g.chapter} style={{ display: "flex", alignItems: "center", padding: "6px 10px 0", borderLeft: gi === 0 ? "none" : "1px solid #eceef2" }}>
              <div style={{ display: "flex", gap: 2 }}>
                {g.tabs.map((t) => (
                  <button key={t.key} onClick={() => selectTab(t.key)} style={state.tab === t.key ? tabOn : tabBase}>{t.label}</button>
                ))}
              </div>
            </div>
          ))}
          {/* 재개발 — NEXT_PUBLIC_FF_REDEV_MAP on 일 때만 노출 */}
          {FF_REDEV_MAP && (
            <div style={{ display: "flex", alignItems: "center", padding: "6px 10px 0", borderLeft: "1px solid #eceef2" }}>
              <Link href="/redev" style={{ ...tabBase, textDecoration: "none" }}>재개발</Link>
            </div>
          )}
          {/* 오피스/건물 — NEXT_PUBLIC_FF_OFFICE_MAP on 일 때만 노출 */}
          {FF_OFFICE_MAP && (
            <div style={{ display: "flex", alignItems: "center", padding: "6px 10px 0", borderLeft: "1px solid #eceef2" }}>
              <Link href="/office" style={{ ...tabBase, textDecoration: "none" }}>오피스/건물</Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Footer() {
  return (
    <footer style={{ borderTop: "1px solid #e4e6ea", background: "#fff" }}>
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "22px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <span style={{ fontSize: 11, color: "#9a9da2" }}>부스패치 무료 시장 데이터 · 본 화면의 수치는 디자인용 예시입니다.</span>
        <Link href="/extras" style={{ fontSize: 11, color: "#b7babe" }}>기존 화면 보관함 →</Link>
      </div>
    </footer>
  );
}

function TabHost() {
  const { state } = useLanding();
  const t = state.tab;
  return (
    <Suspense fallback={<div style={{ padding: 80, textAlign: "center", color: "#9a9da2" }}>불러오는 중...</div>}>
      {t === "market" && <MarketTab />}
      {t === "leading" && <LeadingTab />}
      {t === "grade" && <GradeTab />}
      {t === "gap" && <GapTab />}
      {t === "volume" && <VolumeTab />}
      {t === "daily" && <DailyTab />}
      {t === "subscription" && <SubscriptionTab />}
      {t === "compare" && <CompareTab />}
    </Suspense>
  );
}

function Shell() {
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#f8f9fc" }}>
      <Header />
      <main style={{ flex: 1, width: "100%" }}>
        <TabHost />
      </main>
      <RegionModal />
      <Footer />
    </div>
  );
}

export default function LandingApp() {
  return (
    <LandingProvider>
      <Shell />
    </LandingProvider>
  );
}
