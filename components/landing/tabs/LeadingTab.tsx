"use client";

/** 리딩단지 — 인라인 지역 picker + 대장단지 3카드 + 대표단지 확장 리스트 */
import type { CSSProperties } from "react";
import { useLanding } from "../LandingContext";
import { SECPAD, InfoDot } from "../ui";
import CTABanner from "../CTABanner";
import { SIDO, SIGUNGU_NAMES, BUILDER, seedOf, rng, deltaColor } from "@/lib/landing/data";

/* ── 인라인 지역 picker 스타일 헬퍼 (전체필터 지역 탭 스타일) ── */
const rgRow = (on: boolean): CSSProperties => ({
  display: "flex", alignItems: "center", gap: 9, width: "100%", padding: "8px 12px",
  border: "none", background: on ? "#f0f2f6" : "transparent", borderRadius: 6,
  textAlign: "left", cursor: "pointer", fontFamily: "inherit",
});
const rgBox = (on: boolean): CSSProperties => ({
  width: 18, height: 18, borderRadius: 5, border: `1.5px solid ${on ? "#06b281" : "#cfd3d8"}`,
  background: on ? "#06b281" : "#fff", display: "inline-flex", alignItems: "center",
  justifyContent: "center", flexShrink: 0, transition: "all .12s",
});
const rgLabel = (on: boolean): CSSProperties => ({
  fontSize: 13.5, fontWeight: on ? 700 : 500, color: on ? "#1a1e23" : "#494d52",
  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
});
const rgMark: CSSProperties = { color: "#fff", fontSize: 11, fontWeight: 900, lineHeight: 1 };
const rgCol = (last: boolean): CSSProperties => ({
  padding: "10px 8px", ...(last ? {} : { borderRight: "1px solid #f0f2f6" }),
});

interface RgItem { label: string; on: boolean; onSelect: () => void; }
interface RgColData { title: string; last: boolean; items: RgItem[]; }

const leadSidoList = ["서울", "경기", "인천", "부산"];

export default function LeadingTab() {
  const { state, set } = useLanding();
  const leadRegionLabel = state.leadSido + " " + state.leadSigungu;
  const curSidoKey = SIDO.find((s) => s.name === state.leadSido)!.key;

  /* ── 지역 picker 컬럼 ── */
  const leadRegionCols: RgColData[] = [
    {
      title: "시/도", last: false,
      items: leadSidoList.map((x) => ({
        label: x, on: state.leadSido === x,
        onSelect: () => {
          const sg = (SIGUNGU_NAMES[SIDO.find((s) => s.name === x)!.key] || ["-"])[0];
          set({ leadSido: x, leadSigungu: sg, leadOpen: null });
        },
      })),
    },
    {
      title: "시/군/구", last: true,
      items: (SIGUNGU_NAMES[curSidoKey] || ["-"]).map((x) => ({
        label: x, on: state.leadSigungu === x,
        onSelect: () => set({ leadSigungu: x, leadOpen: null }),
      })),
    },
  ];

  /* ── 대장단지 (champions) ── */
  const lseed = seedOf(state.leadSido + state.leadSigungu);
  const champReasons = [
    "재건축 기대감·학군 수요로 대장 지위 유지",
    "신고가 경신·거래 활발, 지역 시세 견인",
    "대단지 프리미엄·역세권 입지로 방어력 우수",
  ];
  const champions = Array.from({ length: 3 }, (_, i) => {
    const r = rng(lseed + i * 31);
    const nm = BUILDER[Math.floor(r() * BUILDER.length)] + ["", "센트럴", "퍼스트"][i];
    const score = 98 - i * 3 - Math.floor(r() * 2);
    const ppa = 0.6 + r() * 0.9;
    const cap = 3 + r() * 18;
    const sp: number[] = [];
    let v = score - 6;
    for (let j = 0; j < 8; j++) { v += (r() - 0.3) * 3; sp.push(v); }
    const lo = Math.min(...sp), hi = Math.max(...sp), rr = hi - lo || 1;
    return {
      name: nm + (i === 0 ? "" : " " + state.leadSigungu.replace(/[^가-힣]/g, "").slice(0, 2)),
      addr: leadRegionLabel,
      score,
      ppa: ppa.toFixed(2) + "억",
      cap: cap.toFixed(1) + "조",
      rank: i + 1,
      rankStyle: {
        width: 22, height: 22, borderRadius: 7, background: i === 0 ? "#1a1e23" : "#f0f2f6",
        color: i === 0 ? "#fff" : "#63666c", fontSize: 12, fontWeight: 800,
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        flexShrink: 0, marginTop: 1,
      } as CSSProperties,
      spark: sp.map((val, j) => `${(j * (90 / 7)).toFixed(0)},${(26 - ((val - lo) / rr) * 22).toFixed(1)}`).join(" "),
      reason: champReasons[i],
    };
  });

  /* ── 대표단지 (leadReps) ── */
  const leadReps = Array.from({ length: 6 }, (_, i) => {
    const r = rng(lseed + 100 + i * 17);
    const nm = BUILDER[Math.floor(r() * BUILDER.length)] + ["2차", "파크", "리버", "스카이", "포레", "뷰"][i];
    const score = 88 - i * 2 - Math.floor(r() * 3);
    const ppa = 0.4 + r() * 0.6;
    const delta = (r() - 0.4) * 0.6;
    const open = state.leadOpen === i;
    return {
      name: nm,
      addr: leadRegionLabel,
      score,
      ppa: ppa.toFixed(2) + "억",
      delta: (delta > 0 ? "+" : "") + delta.toFixed(2) + "%",
      deltaColor: deltaColor(delta),
      caret: open ? "▴" : "▾",
      open,
      onToggle: () => set({ leadOpen: open ? null : i }),
      detail: [
        { k: "시총", v: (2 + r() * 8).toFixed(1) + "조", c: "#1a1e23" },
        { k: "환금성", v: String(Math.round(60 + r() * 35)), c: "#1a1e23" },
        { k: "호가추세", v: delta > 0 ? "상승" : "보합", c: delta > 0 ? "#06b281" : "#63666c" },
        { k: "상승전환", v: "2025." + (3 + i) + "월", c: "#1a1e23" },
      ],
    };
  });

  return (
    <div className="bp-secpad" style={SECPAD}>
      {/* 헤더 */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.03em" }}>리딩단지</div>
        <div style={{ fontSize: 14, color: "#63666c", marginTop: 3 }}>지역을 끌고 가는 단지는 어디인가?</div>
      </div>

      {/* 인라인 지역 picker */}
      <div style={{ background: "#fff", border: "1px solid #e4e6ea", borderRadius: 12, overflow: "hidden", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, padding: "15px 18px 8px", flexWrap: "wrap" }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: "#1a1e23" }}>지역</span>
          <span style={{ fontSize: 12, color: "#9a9da2" }}>선택한 지역의 리딩단지가 표시됩니다.</span>
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 12, fontWeight: 700, color: "#18997d", background: "#e7f8f4", padding: "2px 10px", borderRadius: 999 }}>{leadRegionLabel}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", borderTop: "1px solid #f0f2f6" }}>
          {leadRegionCols.map((col, ci) => (
            <div key={ci} style={rgCol(col.last)}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#9a9da2", padding: "6px 12px 8px" }}>{col.title}</div>
              <div style={{ maxHeight: 230, overflowY: "auto" }}>
                {col.items.map((it, ii) => (
                  <button key={ii} onClick={it.onSelect} style={rgRow(it.on)}>
                    <span style={rgBox(it.on)}><span style={rgMark}>{it.on ? "✓" : ""}</span></span>
                    <span style={rgLabel(it.on)}>{it.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 대장단지 */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
        <span style={{ fontSize: 15, fontWeight: 800 }}>대장단지</span>
        <span style={{ fontSize: 11, fontWeight: 700, color: "#18997d", background: "#e7f8f4", padding: "2px 9px", borderRadius: 999 }}>{leadRegionLabel}</span>
        <InfoDot title="리딩점수 = 시세·평단가·시총·환금성·거래 활성도 가중합 (0~100)" />
      </div>
      <div className="bp-champ" style={{ marginBottom: 26 }}>
        {champions.map((c, i) => (
          <div key={i} style={{ background: "#fff", border: "1px solid #e4e6ea", borderRadius: 12, padding: "18px 20px" }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                <span className="num" style={c.rankStyle}>{c.rank}</span>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: "#1a1e23" }}>{c.name}</div>
                  <div style={{ fontSize: 11, color: "#9a9da2", marginTop: 3 }}>{c.addr}</div>
                </div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div className="num" style={{ fontSize: 24, fontWeight: 800, color: "#1a1e23", lineHeight: 1 }}>{c.score}</div>
                <div style={{ fontSize: 10, color: "#9a9da2", marginTop: 2 }}>리딩점수</div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 16, marginTop: 14 }}>
              <div>
                <div style={{ fontSize: 10, color: "#9a9da2" }}>평단가</div>
                <div className="num" style={{ fontSize: 14, fontWeight: 700 }}>{c.ppa}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: "#9a9da2" }}>시총</div>
                <div className="num" style={{ fontSize: 14, fontWeight: 700 }}>{c.cap}</div>
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 10, color: "#9a9da2" }}>3개월</div>
                <svg viewBox="0 0 90 26" style={{ width: "100%", maxWidth: 90, height: 22 }}>
                  <polyline points={c.spark} fill="none" stroke="#06b281" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            </div>
            <div style={{ marginTop: 13, paddingTop: 12, borderTop: "1px solid #f0f2f6", fontSize: 11.5, color: "#63666c", lineHeight: 1.5 }}>{c.reason}</div>
          </div>
        ))}
      </div>

      <CTABanner variant="1a" />

      {/* 대표단지 리스트 */}
      <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 12 }}>대표단지</div>
      <div style={{ border: "1px solid #e4e6ea", borderRadius: 12, overflow: "hidden", background: "#fff" }}>
        <div style={{ display: "flex", padding: "11px 16px", background: "#f8f9fc", borderBottom: "1px solid #e4e6ea", fontSize: 12, fontWeight: 700, color: "#63666c" }}>
          <span style={{ flex: 1 }}>단지명</span>
          <span className="num" style={{ width: 88, textAlign: "right" }}>리딩점수</span>
          <span className="num" style={{ width: 96, textAlign: "right" }}>평단가</span>
          <span className="num" style={{ width: 88, textAlign: "right" }}>증감</span>
          <span style={{ width: 26 }} />
        </div>
        {leadReps.map((r, i) => (
          <div key={i}>
            <button
              onClick={r.onToggle}
              style={{ width: "100%", display: "flex", alignItems: "center", padding: "13px 16px", border: "none", background: "none", borderBottom: "1px solid #f0f2f6", textAlign: "left", cursor: "pointer" }}
            >
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: "#1a1e23" }}>{r.name}</span>
                <span style={{ fontSize: 11, color: "#b7babe", marginLeft: 8 }}>{r.addr}</span>
              </span>
              <span className="num" style={{ width: 88, textAlign: "right", fontSize: 13.5, fontWeight: 800, color: "#06b281" }}>{r.score}</span>
              <span className="num" style={{ width: 96, textAlign: "right", fontSize: 13, fontWeight: 700 }}>{r.ppa}</span>
              <span className="num" style={{ width: 88, textAlign: "right", fontSize: 13, fontWeight: 700, color: r.deltaColor }}>{r.delta}</span>
              <span style={{ width: 26, textAlign: "right", color: "#b7babe", fontSize: 13 }}>{r.caret}</span>
            </button>
            {r.open && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: "16px 26px", padding: "14px 16px 16px", background: "#fcfdfe", borderBottom: "1px solid #f0f2f6" }}>
                {r.detail.map((d, di) => (
                  <div key={di}>
                    <div style={{ fontSize: 10, color: "#9a9da2" }}>{d.k}</div>
                    <div className="num" style={{ fontSize: 14, fontWeight: 700, color: d.c, marginTop: 2 }}>{d.v}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <CTABanner variant="1c" />
    </div>
  );
}
