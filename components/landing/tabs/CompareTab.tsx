"use client";

/** #compare 단지 비교 — 동급 대비 비싼가 싼가? (기획서 §단지비교) */
import type { CSSProperties } from "react";
import { useLanding } from "../LandingContext";
import { RegionButton } from "../RegionModal";
import { SECPAD, segBase, segOn } from "../ui";
import CTABanner from "../CTABanner";
import { CompareChart } from "../charts";

const CMP = [
  { tag: "A", color: "#06b281", name: "헬리오시티" },
  { tag: "B", color: "#2f6fe0", name: "래미안대치팰리스" },
  { tag: "C", color: "#8d63e9", name: "아크로리버파크" },
] as const;

const cTabs = [
  { k: "basic", l: "기본정보" },
  { k: "trend", l: "시세추이" },
  { k: "detail", l: "상세비교" },
] as const;

const cmpBasic = [
  { label: "현재 시세", vals: ["24.8억", "38.5억", "52.0억"], hi: 2 },
  { label: "평단가", vals: ["0.78억", "1.18억", "1.42억"], hi: 2 },
  { label: "세대수", vals: ["9,510세대", "1,608세대", "1,612세대"], hi: 0 },
  { label: "준공", vals: ["2018년", "2015년", "2016년"], hi: 0 },
  { label: "용적률", vals: ["285%", "259%", "299%"], hi: 1 },
  { label: "리딩점수", vals: ["91", "98", "97"], hi: 1 },
] as const;

const cmpDetail = [
  { label: "3개월 변동", vals: ["+3.2%", "+4.1%", "+2.8%"], hi: 1, delta: true },
  { label: "전세가율", vals: ["58%", "52%", "48%"], hi: 0 },
  { label: "환금성", vals: ["88", "92", "95"], hi: 2 },
  { label: "학군 점수", vals: ["82", "96", "90"], hi: 1 },
  { label: "역세권", vals: ["도보 8분", "도보 5분", "도보 12분"], hi: 1 },
  { label: "급매율", vals: ["2.1%", "1.6%", "1.9%"], hi: 1 },
] as const;

const cmpTagStyle = (c: string): CSSProperties => ({
  display: "inline-flex", alignItems: "center", justifyContent: "center",
  width: 18, height: 18, borderRadius: 5, background: c, color: "#fff",
  fontSize: 11, fontWeight: 800, marginRight: 7,
});

const chipStyle: CSSProperties = {
  display: "inline-flex", alignItems: "center", background: "#fff",
  border: "1px solid #e4e6ea", borderRadius: 8, padding: "9px 14px",
  fontSize: 13, fontWeight: 700, color: "#1a1e23", cursor: "pointer",
};

export default function CompareTab() {
  const { state, set } = useLanding();
  const cmpIsChart = state.cmpTab === "trend";
  const cmpSrc = state.cmpTab === "detail" ? cmpDetail : cmpBasic;

  const indexBtnStyle: CSSProperties = {
    background: state.cmpIndex ? "#e7f8f4" : "#fff",
    border: `1px solid ${state.cmpIndex ? "#06b281" : "#e4e6ea"}`,
    color: state.cmpIndex ? "#18997d" : "#63666c",
    borderRadius: 8, padding: "6px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer",
  };

  return (
    <div className="bp-secpad" style={SECPAD}>
      {/* 헤더 */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.03em" }}>단지 비교</div>
        <div style={{ fontSize: 14, color: "#63666c", marginTop: 3 }}>이 단지, 동급 대비 비싼가 싼가?</div>
      </div>

      {/* 지역 필터 */}
      <div style={{ marginBottom: 16 }}>
        <RegionButton feat="compare" />
      </div>

      {/* A/B/C 칩 */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        {CMP.map((c) => (
          <button key={c.tag} style={chipStyle}>
            <span style={cmpTagStyle(c.color)}>{c.tag}</span>{c.name}
          </button>
        ))}
        <button style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#f0f2f6", border: "1px dashed #c3c6cb", color: "#63666c", borderRadius: 8, padding: "9px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M12 5v14M5 12h14" />
          </svg>
          단지 검색
        </button>
      </div>

      {/* 내부 탭 토글 */}
      <div className="hscroll" style={{ marginBottom: 16 }}>
        <div style={{ display: "inline-flex", background: "#f0f2f6", padding: 3, borderRadius: 8, gap: 2, width: "max-content" }}>
          {cTabs.map((t) => (
            <button key={t.k} onClick={() => set({ cmpTab: t.k })} style={state.cmpTab === t.k ? segOn : segBase}>{t.l}</button>
          ))}
        </div>
      </div>

      <CTABanner variant="1a" />

      {cmpIsChart ? (
        <div style={{ background: "#fff", border: "1px solid #e4e6ea", borderRadius: 12, padding: "18px 20px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 6 }}>
            <div style={{ display: "flex", gap: 14 }}>
              {CMP.map((c) => (
                <span key={c.tag} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, color: "#63666c" }}>
                  <span style={{ width: 14, height: 2, background: c.color, display: "inline-block", borderRadius: 2 }} />
                  {c.tag} {c.name}
                </span>
              ))}
            </div>
            <button onClick={() => set((s) => ({ cmpIndex: !s.cmpIndex }))} style={indexBtnStyle}>시작점 100 지수화</button>
          </div>
          <div style={{ width: "100%", position: "relative", marginTop: 6 }}>
            <CompareChart indexed={state.cmpIndex} />
          </div>
        </div>
      ) : (
        <div style={{ border: "1px solid #e4e6ea", borderRadius: 12, overflow: "hidden", background: "#fff" }}>
          <div className="hscroll">
            <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", minWidth: 520, fontSize: 13 }}>
              <thead>
                <tr style={{ background: "#f8f9fc" }}>
                  <th style={{ padding: "12px 16px", textAlign: "left", fontSize: 12, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea" }}>항목</th>
                  {CMP.map((c) => (
                    <th key={c.tag} style={{ padding: "12px 16px", textAlign: "right", fontSize: 12, fontWeight: 800, color: "#1a1e23", borderBottom: "1px solid #e4e6ea", whiteSpace: "nowrap" }}>
                      <span style={cmpTagStyle(c.color)}>{c.tag}</span>{c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cmpSrc.map((r) => {
                  const delta = "delta" in r ? r.delta : false;
                  return (
                    <tr key={r.label}>
                      <td style={{ padding: "12px 16px", borderBottom: "1px solid #f0f2f6", color: "#63666c" }}>{r.label}</td>
                      {r.vals.map((v, i) => (
                        <td key={i} className="num" style={{
                          padding: "12px 16px", borderBottom: "1px solid #f0f2f6", textAlign: "right",
                          fontWeight: i === r.hi ? 800 : 600,
                          color: delta
                            ? (v.startsWith("+") ? "#06b281" : v.startsWith("-") ? "#ec432c" : "#1a1e23")
                            : (i === r.hi ? "#06b281" : "#1a1e23"),
                        }}>{v}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <CTABanner variant="1c" />
    </div>
  );
}
