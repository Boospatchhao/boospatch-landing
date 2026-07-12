"use client";

/**
 * 기존 화면 보관함 (/extras)
 * v2 8탭 기획에 포함되지 않았거나, 신규 디자인에서 단순화되며 빠진
 * 기존 컴포넌트들을 잃지 않도록 한곳에 모아 둠. (기획 재검토용)
 */
import { Component, lazy, Suspense, useState, type ReactNode } from "react";
import Link from "next/link";

const LEGACY: { key: string; label: string; note: string; load: () => Promise<{ default: React.ComponentType }> }[] = [
  { key: "cycle", label: "상승순서 (사이클)", note: "v2 IA에서 제외됨 — 지역 상승 사이클 타임라인", load: () => import("@/components/tabs/Tab4Cycle") },
  { key: "kb", label: "KB 시계열 상세", note: "신규 시황은 트렌드 단순화 — 매매·전세·월세·매수우위 4지표 + 이동평균/골든크로스", load: () => import("@/components/tabs/Tab2KB") },
  { key: "field", label: "현장지수 상세 드릴다운", note: "신규는 시황에 통합 — 시도→시군구 카드 그리드 + 4주 추이", load: () => import("@/components/tabs/Tab1FieldIndex") },
  { key: "daily", label: "실거래 · 지역현황/지도", note: "신규 실거래는 표 중심 — TradesMap·지역현황·반등 상세 포함", load: () => import("@/components/tabs/Tab9DailyTrades") },
  { key: "compare", label: "단지비교 · 커플링 추천", note: "신규 비교에 없는 커플링(평단가±5%·상관계수) 추천 + 실 검색", load: () => import("@/components/tabs/TabCompare") },
  { key: "heatmap", label: "전국 히트맵 (실데이터)", note: "신규 지도로 대체 — 매매/전세 토글 + 기간 슬라이더", load: () => import("@/components/KoreaHeatmap") },
];

class Boundary extends Component<{ children: ReactNode; resetKey: string }, { err: boolean }> {
  state = { err: false };
  static getDerivedStateFromError() { return { err: true }; }
  componentDidUpdate(prev: { resetKey: string }) { if (prev.resetKey !== this.props.resetKey && this.state.err) this.setState({ err: false }); }
  render() {
    if (this.state.err) {
      return <div style={{ padding: 40, textAlign: "center", color: "#9a9da2", fontSize: 14 }}>이 화면은 실데이터/환경 연동이 필요해 보관함에서 미리보기가 제한됩니다.</div>;
    }
    return this.props.children;
  }
}

export default function ExtrasPage() {
  const [active, setActive] = useState<string | null>(null);
  const item = LEGACY.find((l) => l.key === active);
  const LazyView = item ? lazy(item.load) : null;

  return (
    <div style={{ minHeight: "100vh", background: "#f8f9fc" }}>
      <div style={{ position: "sticky", top: 0, zIndex: 100, background: "rgba(255,255,255,0.94)", backdropFilter: "blur(12px)", borderBottom: "1px solid #e4e6ea" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "0 16px", height: 56, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
            <span style={{ fontSize: 17, fontWeight: 800, letterSpacing: "-.02em" }}>기존 화면 보관함</span>
            <span style={{ fontSize: 12, color: "#9a9da2" }}>v2 기획 미포함 · 재검토용</span>
          </div>
          <Link href="/" style={{ fontSize: 13, fontWeight: 700, color: "#18997d" }}>← 새 랜딩으로</Link>
        </div>
      </div>

      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "22px 16px 96px" }}>
        <div style={{ background: "#fff4e5", border: "1px solid #ffe3bf", borderRadius: 12, padding: "14px 18px", marginBottom: 20, fontSize: 13, color: "#8a5a12", lineHeight: 1.6 }}>
          아래 화면들은 <b>기존에는 있었지만 v2 8탭 기획에는 포함되지 않았거나</b> 신규 디자인에서 단순화되며 빠진 콘텐츠입니다.
          삭제하지 않고 모아 두었으니, 살릴 것/버릴 것을 판단해 주세요.
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 22 }}>
          {LEGACY.map((l) => (
            <button
              key={l.key}
              onClick={() => setActive(l.key)}
              style={{
                textAlign: "left", background: active === l.key ? "#e7f8f4" : "#fff",
                border: `1px solid ${active === l.key ? "#06b281" : "#e4e6ea"}`, borderRadius: 10, padding: "12px 15px",
                cursor: "pointer", width: 260, maxWidth: "100%",
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: active === l.key ? "#18997d" : "#1a1e23" }}>{l.label}</div>
              <div style={{ fontSize: 11.5, color: "#9a9da2", marginTop: 4, lineHeight: 1.5 }}>{l.note}</div>
            </button>
          ))}
        </div>

        {item && LazyView ? (
          <div style={{ background: "#fff", border: "1px solid #e4e6ea", borderRadius: 14, padding: "8px 8px 16px", overflow: "hidden" }}>
            <Boundary resetKey={active ?? ""}>
              <Suspense fallback={<div style={{ padding: 40, textAlign: "center", color: "#9a9da2" }}>불러오는 중...</div>}>
                <LazyView />
              </Suspense>
            </Boundary>
          </div>
        ) : (
          <div style={{ padding: 60, textAlign: "center", color: "#b7babe", fontSize: 14, background: "#fff", border: "1px dashed #e4e6ea", borderRadius: 14 }}>
            위에서 보관된 화면을 선택하면 여기 미리보기가 표시됩니다.
          </div>
        )}
      </div>
    </div>
  );
}
