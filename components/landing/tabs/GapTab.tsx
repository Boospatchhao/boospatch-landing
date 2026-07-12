"use client";

/** 평형갭 탭 — 같은 단지 내 저평가 평형 (「부스패치 랜딩.dc.html」 #gap 이식) */
import { useLanding } from "../LandingContext";
import { RegionButton } from "../RegionModal";
import { SECPAD, segBase, segOn } from "../ui";
import CTABanner from "../CTABanner";
import { GAP_PAIRS, GAP_DATA, seedOf, rng } from "@/lib/landing/data";

interface GapRowVM {
  name: string;
  addr: string;
  smallPy: string;
  largePy: string;
  small: string;
  large: string;
  gapAmt: string;
  gapPct: string;
  gapColor: string;
  gapPpa: string;
  smallPath: string;
  largePath: string;
  sDotX: string;
  sDotY: string;
  lDotX: string;
  lDotY: string;
}

const gapColorOf = (v: number) => (v <= 8 ? "#18997d" : v <= 20 ? "#f08a3c" : "#63666c");

export default function GapTab() {
  const { state, set } = useLanding();
  const gapPair = state.gapPair;
  const gReg = state.reg.gap;

  const pairMeta = GAP_PAIRS.find((p) => p.key === gapPair) || GAP_PAIRS[1];

  const gRows = GAP_DATA[gapPair]
    .filter((r) => (gReg.s === "전체" || r.sido === gReg.s) && (gReg.g === "전체" || r.sg === gReg.g))
    .map((r) => ({ ...r, amt: r.large - r.small, pct: ((r.large - r.small) / r.small) * 100 }))
    .sort((a, b) => b.pct - a.pct);

  const gapRows: GapRowVM[] = gRows.map((r, idx) => {
    const rnd = rng(seedOf(r.name) + idx);
    const s: number[] = [];
    const l: number[] = [];
    let sv = r.small * 0.95;
    let lv = r.large * 0.94;
    for (let i = 0; i < 6; i++) {
      sv += (rnd() - 0.4) * r.small * 0.018;
      lv += (rnd() - 0.4) * r.large * 0.018;
      s.push(sv);
      l.push(lv);
    }
    s[5] = r.small;
    l[5] = r.large;
    const all = [...s, ...l];
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    const rr = hi - lo || 1;
    const X = (i: number) => 8 + i * (104 / 5);
    const Y = (v: number) => 36 - ((v - lo) / rr) * 30;
    return {
      name: r.name,
      addr: r.addr,
      smallPy: pairMeta.s,
      largePy: pairMeta.l,
      small: r.small.toFixed(1) + "억",
      large: r.large.toFixed(1) + "억",
      gapAmt: r.amt.toFixed(1) + "억",
      gapPct: r.pct.toFixed(1) + "%",
      gapColor: gapColorOf(r.pct),
      gapPpa: "평단 " + (r.amt / ((parseInt(pairMeta.l) - parseInt(pairMeta.s)) || 10)).toFixed(2) + "억",
      smallPath: s.map((v, i) => `${X(i).toFixed(0)},${Y(v).toFixed(1)}`).join(" "),
      largePath: l.map((v, i) => `${X(i).toFixed(0)},${Y(v).toFixed(1)}`).join(" "),
      sDotX: X(5).toFixed(0),
      sDotY: Y(s[5]).toFixed(1),
      lDotX: X(5).toFixed(0),
      lDotY: Y(l[5]).toFixed(1),
    };
  });

  return (
    <div className="bp-secpad" style={SECPAD}>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.03em" }}>평형갭</div>
        <div style={{ fontSize: 14, color: "#63666c", marginTop: 3 }}>같은 단지에서 저평가된 평형은?</div>
      </div>

      <div className="hscroll" style={{ marginBottom: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, width: "max-content" }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: "#9a9da2" }}>평형</span>
          <div style={{ display: "inline-flex", background: "#f0f2f6", padding: 3, borderRadius: 8, gap: 2 }}>
            {GAP_PAIRS.map((p) => (
              <button key={p.key} onClick={() => set({ gapPair: p.key })} style={gapPair === p.key ? segOn : segBase}>
                {p.label}
              </button>
            ))}
          </div>
          <span style={{ width: 1, height: 16, background: "#e4e6ea" }} />
          <RegionButton feat="gap" />
        </div>
      </div>

      <CTABanner variant="1a" />

      {/* 데스크탑 테이블 */}
      <div className="bp-hide-m" style={{ border: "1px solid #e4e6ea", borderRadius: 12, overflow: "hidden", background: "#fff" }}>
        <div className="hscroll">
          <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", minWidth: 840, fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#f8f9fc" }}>
                <th style={{ padding: "11px 16px", textAlign: "left", fontSize: 12, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea" }}>단지명 · 위치</th>
                <th style={{ padding: "11px 14px", textAlign: "right", fontSize: 12, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea" }}>소형</th>
                <th style={{ padding: "11px 14px", textAlign: "right", fontSize: 12, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea" }}>대형</th>
                <th style={{ padding: "11px 14px", textAlign: "right", fontSize: 12, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea" }}>갭금액</th>
                <th style={{ padding: "11px 14px", textAlign: "right", fontSize: 12, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea" }}>
                  갭% <span style={{ fontWeight: 500, color: "#b7babe" }}>(평단대비)</span>
                </th>
                <th style={{ padding: "11px 16px", textAlign: "center", fontSize: 12, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea" }}>4주 추이</th>
              </tr>
            </thead>
            <tbody>
              {gapRows.map((r) => (
                <tr key={r.name}>
                  <td style={{ padding: "12px 16px", borderBottom: "1px solid #f0f2f6", whiteSpace: "nowrap" }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: "#1a1e23" }}>{r.name}</span>
                    <div style={{ fontSize: 11, color: "#b7babe", marginTop: 2 }}>{r.addr}</div>
                  </td>
                  <td className="num" style={{ padding: "12px 14px", borderBottom: "1px solid #f0f2f6", textAlign: "right", fontWeight: 700 }}>
                    {r.small}
                    <div style={{ fontSize: 10, color: "#b7babe", fontWeight: 500, marginTop: 2 }}>{r.smallPy}</div>
                  </td>
                  <td className="num" style={{ padding: "12px 14px", borderBottom: "1px solid #f0f2f6", textAlign: "right", fontWeight: 700 }}>
                    {r.large}
                    <div style={{ fontSize: 10, color: "#b7babe", fontWeight: 500, marginTop: 2 }}>{r.largePy}</div>
                  </td>
                  <td className="num" style={{ padding: "12px 14px", borderBottom: "1px solid #f0f2f6", textAlign: "right", fontWeight: 700, color: "#31353a" }}>{r.gapAmt}</td>
                  <td className="num" style={{ padding: "12px 14px", borderBottom: "1px solid #f0f2f6", textAlign: "right", fontWeight: 800, color: r.gapColor }}>
                    {r.gapPct}
                    <div style={{ fontSize: 10, color: "#9a9da2", fontWeight: 600, marginTop: 2 }}>{r.gapPpa}</div>
                  </td>
                  <td style={{ padding: "8px 16px", borderBottom: "1px solid #f0f2f6" }}>
                    <svg viewBox="0 0 120 40" style={{ width: 120, height: 38, display: "block", margin: "0 auto" }}>
                      <polyline points={r.smallPath} fill="none" stroke="#06b281" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      <polyline points={r.largePath} fill="none" stroke="#f08a3c" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      <circle cx={r.sDotX} cy={r.sDotY} r="2.6" fill="#06b281" />
                      <circle cx={r.lDotX} cy={r.lDotY} r="2.6" fill="#f08a3c" />
                    </svg>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", gap: 16, padding: "10px 16px", borderTop: "1px solid #f0f2f6", background: "#fcfdfe", fontSize: 11, color: "#9a9da2" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 14, height: 2, background: "#06b281", display: "inline-block" }} />소형
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 14, height: 2, background: "#f08a3c", display: "inline-block" }} />대형
          </span>
        </div>
      </div>

      {/* 모바일 카드 */}
      <div className="bp-only-m" style={{ display: "none", flexDirection: "column", gap: 10 }}>
        {gapRows.map((r) => (
          <div key={r.name} style={{ background: "#fff", border: "1px solid #e4e6ea", borderRadius: 12, padding: "14px 16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{r.name}</div>
                <div style={{ fontSize: 11, color: "#b7babe", marginTop: 2 }}>{r.addr}</div>
              </div>
              <span className="num" style={{ fontSize: 16, fontWeight: 800, color: r.gapColor }}>{r.gapPct}</span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px 18px" }}>
              <div>
                <div style={{ fontSize: 10, color: "#9a9da2" }}>소형 {r.smallPy}</div>
                <div className="num" style={{ fontSize: 14, fontWeight: 700 }}>{r.small}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: "#9a9da2" }}>대형 {r.largePy}</div>
                <div className="num" style={{ fontSize: 14, fontWeight: 700 }}>{r.large}</div>
              </div>
              <div>
                <div style={{ fontSize: 10, color: "#9a9da2" }}>갭금액</div>
                <div className="num" style={{ fontSize: 14, fontWeight: 700 }}>{r.gapAmt}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <CTABanner variant="1c" />
    </div>
  );
}
