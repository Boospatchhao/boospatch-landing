"use client";

/** 전국 급지표 — 전국→권역→시도→시군구 드릴다운 피라미드 + 시군구 리프 평단가 매트릭스 */
import { useLanding } from "../LandingContext";
import { RegionButton } from "../RegionModal";
import { SECPAD, InfoDot } from "../ui";
import CTABanner from "../CTABanner";
import {
  KWON, GRADE_C, GRADE_TINT, GRADE_NAME, BUILDER, DONG_POOL,
  leafSigungu, sigunguOf, gradeOf, ppaOf, seedOf, rng, lerpHex,
} from "@/lib/landing/data";

interface PyramidRow {
  grade: number; poly: string; fill: string; stroke: string; strokeW: number;
  labelColor: string; labelWeight: number; countColor: string; count: number; share: string;
  onSelect: () => void;
}
interface Member { name: string; count: string; showCount: boolean; onSelect: () => void; }
interface TierPanelData {
  grade: number; name: string | null; color: string; count: number;
  childLabel: string; hint: string; members: Member[]; empty: boolean;
}
interface ScopeStats { scope: string; total: number; avgPpa: string; }
interface Cell { text: string; style: React.CSSProperties; }
interface Band { label: string; cells: Cell[]; }
interface MatrixData {
  title: string; grade: number; gradeName: string | null; gradeColor: string;
  ppa: string; complexes: number; dongs: string[]; bands: Band[];
}
interface Child { name: string; dist: number[]; total: number; repGrade: number; }

export default function GradeTab() {
  const { state, set } = useLanding();
  const gScope = state.gradeScope;
  const gLevel = gScope.length;
  const gCrumbLabels = ["전국", ...gScope];
  const gradeLeaf = gLevel === 3;

  let pyramid: PyramidRow[] | null = null;
  let tierPanel: TierPanelData | null = null;
  let scopeStats: ScopeStats | null = null;
  let matrix: MatrixData | null = null;

  if (!gradeLeaf) {
    const leaves = leafSigungu(gScope);
    const dist = [0, 0, 0, 0, 0, 0];
    leaves.forEach((l) => dist[l.grade]++);
    const total = leaves.length || 1;

    // children at this level for tier panel
    let childNames: string[];
    if (gLevel === 0) childNames = KWON.map((k) => k.name);
    else if (gLevel === 1) childNames = (KWON.find((x) => x.name === gScope[0])?.sido) || [];
    else childNames = sigunguOf(gScope[1]);

    // per-child grade distribution
    const children: Child[] = childNames.map((name) => {
      const sub = gLevel === 0 ? [name] : gLevel === 1 ? [gScope[0], name] : [gScope[0], gScope[1]];
      const cl = gLevel === 2 ? [{ grade: gradeOf(gScope[1], name) }] : leafSigungu(sub);
      const cd = [0, 0, 0, 0, 0, 0];
      cl.forEach((l) => cd[l.grade]++);
      return { name, dist: cd, total: cl.length || 1, repGrade: cd.indexOf(Math.max(...cd.slice(1)), 1) };
    });

    const W = 252;
    pyramid = [1, 2, 3, 4, 5].map((g) => {
      const on = state.gradeTier === g;
      const topW = (W * (g - 1)) / 5, botW = (W * g) / 5, cx = W / 2;
      return {
        grade: g, count: dist[g], share: Math.round((dist[g] / total) * 100) + "%",
        poly: `${(cx - topW / 2).toFixed(1)},0 ${(cx + topW / 2).toFixed(1)},0 ${(cx + botW / 2).toFixed(1)},46 ${(cx - botW / 2).toFixed(1)},46`,
        fill: (on ? GRADE_C[g] : GRADE_TINT[g]) as string, stroke: GRADE_C[g] as string, strokeW: on ? 0 : 1.2,
        labelColor: on ? "#1a1e23" : "#63666c", labelWeight: on ? 800 : 600, countColor: on ? "#1a1e23" : "#9a9da2",
        onSelect: () => set({ gradeTier: g }),
      };
    });

    // tier panel: children having members in selected tier
    const tg = state.gradeTier;
    const members: Member[] = children
      .filter((ch) => ch.dist[tg] > 0)
      .sort((a, b) => b.dist[tg] - a.dist[tg])
      .map((ch) => {
        const drillTo = gLevel === 0 ? [ch.name] : gLevel === 1 ? [gScope[0], ch.name] : [gScope[0], gScope[1], ch.name];
        return {
          name: ch.name, count: gLevel === 2 ? "" : ch.dist[tg] + "개", showCount: gLevel < 2,
          onSelect: () => set({ gradeScope: drillTo, gradeTier: gLevel === 2 ? state.gradeTier : 1 }),
        };
      });
    const childLabel = ["권역", "시도", "시군구"][gLevel];
    tierPanel = {
      grade: tg, name: GRADE_NAME[tg], color: GRADE_C[tg] as string, count: dist[tg],
      childLabel, hint: "눌러서 " + childLabel + " 드릴다운", members, empty: members.length === 0,
    };
    scopeStats = {
      scope: gCrumbLabels[gLevel] || "전국", total,
      avgPpa: (leaves.reduce((a, l) => a + l.ppa, 0) / total).toFixed(2) + "억",
    };
  } else {
    // 시군구 leaf → 평단가 매트릭스
    const sido = gScope[1], sg = gScope[2];
    const rr = rng(seedOf(sg + sido) + 3);
    const dongs = DONG_POOL.slice(0, 4);
    const bands: Band[] = [
      { lo: "1.2억+", hi: 5 }, { lo: "0.9~1.2억", hi: 4 }, { lo: "0.6~0.9억", hi: 3 },
      { lo: "0.4~0.6억", hi: 2 }, { lo: "0.4억-", hi: 1 },
    ].map((b, bi) => ({
      label: b.lo,
      cells: dongs.map(() => {
        const has = rr() > 0.5;
        const shade = lerpHex("#ffffff", "#c8f0e8", ((4 - bi) / 4) * 0.85);
        return {
          text: has ? BUILDER[Math.floor(rr() * BUILDER.length)] : "·",
          style: {
            padding: 10, textAlign: "center", fontSize: 11.5, fontWeight: has ? 700 : 400,
            color: has ? "#1a1e23" : "#d5d8dc", borderBottom: "1px solid #f0f2f6",
            background: has ? shade : "#fff", whiteSpace: "nowrap",
          } as React.CSSProperties,
        };
      }),
    }));
    const g = gradeOf(sido, sg);
    matrix = {
      title: sg, grade: g, gradeName: GRADE_NAME[g], gradeColor: GRADE_C[g] as string,
      ppa: ppaOf(sido, sg).toFixed(2) + "억", complexes: Math.round(12 + rr() * 60), dongs, bands,
    };
  }

  return (
    <div className="bp-secpad" style={SECPAD}>
      {/* header */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
        <span style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.03em" }}>전국 급지표</span>
        <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 9px", borderRadius: 999, background: "#fff4e5", color: "#b65a05" }}>베타</span>
      </div>
      <div style={{ fontSize: 14, color: "#63666c", marginBottom: 16 }}>이 동네는 전국에서 몇 급지인가?</div>

      {/* region open */}
      <div style={{ marginBottom: 16 }}><RegionButton feat="grade" /></div>

      {/* scope breadcrumb */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 18, padding: "11px 15px", background: "#fff", border: "1px solid #e4e6ea", borderRadius: 10 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: "#9a9da2", marginRight: 2 }}>단위</span>
        {gCrumbLabels.map((c, i) => {
          const last = i === gCrumbLabels.length - 1;
          return (
            <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <button
                onClick={() => set({ gradeScope: gScope.slice(0, i), gradeTier: 1 })}
                style={{ background: "none", border: "none", padding: "2px 4px", fontSize: 13, fontWeight: last ? 800 : 600, color: last ? "#1a1e23" : "#18997d", whiteSpace: "nowrap", cursor: "pointer" }}
              >
                {c}
              </button>
              {!last && <span style={{ color: "#c3c6cb", fontSize: 13 }}>›</span>}
            </span>
          );
        })}
      </div>

      {/* leaf: 평단가 매트릭스 */}
      {gradeLeaf && matrix && (
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", background: "#fff", border: "1px solid #e4e6ea", borderRadius: 12, padding: "18px 20px", marginBottom: 16 }}>
            <span style={{ width: 8, height: 36, borderRadius: 4, background: matrix.gradeColor, flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 120 }}>
              <div style={{ fontSize: 18, fontWeight: 800 }}>{matrix.title}</div>
              <div style={{ fontSize: 12, color: "#9a9da2", marginTop: 2, whiteSpace: "nowrap" }}>{matrix.grade}급지 · {matrix.gradeName}</div>
            </div>
            <div style={{ textAlign: "right", flexShrink: 0 }}>
              <div style={{ fontSize: 10, color: "#9a9da2", whiteSpace: "nowrap" }}>평균 평단가</div>
              <div className="num" style={{ fontSize: 18, fontWeight: 800 }}>{matrix.ppa}</div>
            </div>
            <div style={{ textAlign: "right", flexShrink: 0 }}>
              <div style={{ fontSize: 10, color: "#9a9da2", whiteSpace: "nowrap" }}>100세대↑ 단지</div>
              <div className="num" style={{ fontSize: 18, fontWeight: 800, whiteSpace: "nowrap" }}>{matrix.complexes}개</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <span style={{ fontSize: 14, fontWeight: 700 }}>평단가 매트릭스</span>
            <span style={{ fontSize: 11, color: "#9a9da2" }}>읍면동 × 평단가 밴드 · 단지 서열 지형도</span>
          </div>
          <div className="hscroll" style={{ border: "1px solid #e4e6ea", borderRadius: 12, background: "#fff" }}>
            <table style={{ borderCollapse: "separate", borderSpacing: 0, minWidth: 560, width: "100%" }}>
              <thead>
                <tr>
                  <th style={{ position: "sticky", left: 0, background: "#f8f9fc", padding: "11px 14px", textAlign: "left", fontSize: 11, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea", zIndex: 1 }}>평단가 밴드</th>
                  {matrix.dongs.map((d) => (
                    <th key={d} style={{ padding: "11px 12px", textAlign: "center", fontSize: 11, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea", whiteSpace: "nowrap" }}>{d}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.bands.map((b) => (
                  <tr key={b.label}>
                    <td className="num" style={{ position: "sticky", left: 0, background: "#fff", padding: "10px 14px", fontSize: 11.5, fontWeight: 700, color: "#31353a", borderBottom: "1px solid #f0f2f6", whiteSpace: "nowrap" }}>{b.label}</td>
                    {b.cells.map((c, ci) => (
                      <td key={ci} style={c.style}>{c.text}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <CTABanner variant="1a" />

      {/* pyramid + tier panel */}
      {!gradeLeaf && pyramid && tierPanel && scopeStats && (
        <div className="bp-2col" style={{ gridTemplateColumns: "minmax(0,420px) minmax(0,1fr)", alignItems: "start", gap: 26 }}>
          {/* real pyramid */}
          <div style={{ background: "#fff", border: "1px solid #e4e6ea", borderRadius: 12, padding: "20px 22px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{scopeStats.scope} 급지 분포</span>
              <InfoDot title="급지 = 시군구 평단가 분위수 + 입지점수 가중 (1급지 최고 ~ 5급지 외곽)" />
            </div>
            <div style={{ fontSize: 11.5, color: "#9a9da2", marginBottom: 14 }}>
              총 <b className="num" style={{ color: "#63666c" }}>{scopeStats.total}</b>개 시군구 · 평균 평단가 <b className="num" style={{ color: "#63666c" }}>{scopeStats.avgPpa}</b>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              {pyramid.map((p) => (
                <button
                  key={p.grade}
                  onClick={p.onSelect}
                  style={{ display: "flex", alignItems: "center", gap: 10, background: "none", border: "none", padding: "2px 0", textAlign: "left", cursor: "pointer" }}
                  onMouseEnter={(e) => { e.currentTarget.style.opacity = "0.88"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.opacity = "1"; }}
                >
                  <span style={{ width: 58, flexShrink: 0, textAlign: "right", fontSize: 12, fontWeight: p.labelWeight, color: p.labelColor }}>{p.grade}급지</span>
                  <svg viewBox={`0 0 252 46`} style={{ flex: 1, height: 44, display: "block" }}>
                    <polygon points={p.poly} fill={p.fill} stroke={p.stroke} strokeWidth={p.strokeW} />
                  </svg>
                  <span style={{ width: 78, flexShrink: 0, textAlign: "left" }}>
                    <span className="num" style={{ fontSize: 14, fontWeight: 800, color: p.countColor }}>{p.count}</span>
                    <span className="num" style={{ fontSize: 10.5, color: "#9a9da2", marginLeft: 4 }}>{p.share}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* tier panel */}
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 14 }}>
              <span style={{ width: 14, height: 14, borderRadius: 4, background: tierPanel.color, display: "inline-block" }} />
              <span style={{ fontSize: 15, fontWeight: 800 }}>{tierPanel.grade}급지 · {tierPanel.name}</span>
              <span className="num" style={{ fontSize: 12, fontWeight: 600, color: "#9a9da2" }}>{tierPanel.count}개 시군구</span>
            </div>
            <div style={{ fontSize: 11.5, color: "#9a9da2", marginBottom: 12 }}>{tierPanel.childLabel} · {tierPanel.hint}</div>
            {tierPanel.empty && (
              <div style={{ padding: 28, textAlign: "center", color: "#b7babe", fontSize: 13, background: "#fff", border: "1px dashed #e4e6ea", borderRadius: 12 }}>이 단위에 해당 급지가 없습니다.</div>
            )}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 9 }}>
              {tierPanel.members.map((m) => (
                <button
                  key={m.name}
                  onClick={m.onSelect}
                  style={{ display: "inline-flex", alignItems: "center", gap: 7, whiteSpace: "nowrap", background: "#fff", border: "1px solid #e4e6ea", borderRadius: 8, padding: "8px 13px", fontSize: 13, fontWeight: 700, color: "#1a1e23", cursor: "pointer" }}
                  onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#06b281"; e.currentTarget.style.color = "#18997d"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.borderColor = "#e4e6ea"; e.currentTarget.style.color = "#1a1e23"; }}
                >
                  {m.name}
                  {m.showCount && <span className="num" style={{ fontSize: 11, fontWeight: 600, color: "#9a9da2" }}>{m.count}</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <CTABanner variant="1c" />
    </div>
  );
}
