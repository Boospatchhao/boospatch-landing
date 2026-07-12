"use client";

/** 랜딩 v2 공용 UI 프리미티브 — 세그먼트 토글 · 판정바 · 탭헤더 · ⓘ툴팁 (기획서 §2) */
import type { CSSProperties, ReactNode } from "react";

/* 세그먼트 컨트롤 (배경 pill 스위처) */
export const segBase: CSSProperties = { background: "none", border: "none", padding: "6px 14px", borderRadius: 6, fontSize: 13, fontWeight: 600, color: "#63666c", whiteSpace: "nowrap", cursor: "pointer" };
export const segOn: CSSProperties = { background: "#fff", border: "none", padding: "6px 14px", borderRadius: 6, fontSize: 13, fontWeight: 700, color: "#1a1e23", boxShadow: "0 1px 2px rgba(26,30,35,.08)", whiteSpace: "nowrap", cursor: "pointer" };
export const chipBase: CSSProperties = { background: "#fff", border: "1px solid #e4e6ea", borderRadius: 6, padding: "5px 13px", fontSize: 13, fontWeight: 700, color: "#63666c", whiteSpace: "nowrap", cursor: "pointer" };
export const chipOn: CSSProperties = { background: "#06b281", border: "1px solid #06b281", borderRadius: 6, padding: "5px 13px", fontSize: 13, fontWeight: 700, color: "#fff", whiteSpace: "nowrap", cursor: "pointer" };

export function SegGroup({ children }: { children: ReactNode }) {
  return <div style={{ display: "inline-flex", background: "#f0f2f6", padding: 3, borderRadius: 8, gap: 2, flexShrink: 0 }}>{children}</div>;
}

/** 세그먼트 옵션 목록 렌더 헬퍼 */
export function Seg<T extends string>({ options, value, onChange }: { options: { k: T; l: string }[]; value: T; onChange: (k: T) => void }) {
  return (
    <SegGroup>
      {options.map((o) => (
        <button key={o.k} onClick={() => onChange(o.k)} style={value === o.k ? segOn : segBase}>{o.l}</button>
      ))}
    </SegGroup>
  );
}

/** 탭 헤더 — 제목 + 핵심질문 서브타이틀 (+베타 뱃지 옵션) */
export function TabHeader({ title, question, beta, right }: { title: string; question: string; beta?: boolean; right?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.03em" }}>{title}</span>
          {beta && <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 9px", borderRadius: 999, background: "#fff4e5", color: "#b65a05" }}>베타</span>}
        </div>
        <div style={{ fontSize: 14, color: "#63666c", marginTop: 3 }}>{question}</div>
      </div>
      {right}
    </div>
  );
}

/** 판정 한 줄 (검정 바) — Verdict-first (기획서 §2-1) */
export function Verdict({ icon, head, sub, right }: { icon: string; head: string; sub: string; right?: ReactNode }) {
  return (
    <div className="bp-verdict" style={{ display: "flex", alignItems: "center", gap: 16, background: "#1a1e23", borderRadius: 14, padding: "16px 22px", color: "#fff", marginBottom: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 11, flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 22, lineHeight: 1 }}>{icon}</span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: "-.02em" }}>{head}</div>
          <div style={{ fontSize: 12.5, color: "rgba(255,255,255,.6)", marginTop: 2 }}>{sub}</div>
        </div>
      </div>
      {right}
    </div>
  );
}

/** ⓘ 산식 툴팁 (기획서 §2-5) */
export function InfoDot({ title }: { title: string }) {
  return (
    <span title={title} style={{ width: 15, height: 15, borderRadius: 999, background: "#f0f2f6", color: "#63666c", fontSize: 10, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "help", flexShrink: 0 }}>i</span>
  );
}

/** 섹션 컨테이너 padding (모바일 bp-secpad로 재정의) */
export const SECPAD: CSSProperties = { maxWidth: 1200, margin: "0 auto", padding: "22px 16px 96px" };
