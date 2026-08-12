"use client";

/** 평형갭 탭 — 같은 단지 내 저평가 평형 (「부스패치 랜딩.dc.html」 #gap 이식) */
import { useLanding } from "../LandingContext";
import { RegionButton } from "../RegionModal";
import { SECPAD, segBase, segOn } from "../ui";
import CTABanner from "../CTABanner";
import GapDanjiTable, { type GapDanjiRow } from "../GapDanjiTable";
import { GAP_PAIRS, GAP_DATA } from "@/lib/landing/data";
import { buildFinderRow } from "@/lib/landing/finder";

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

  /* ── 평형갭 단지 행 (두 평형 가격 강조 + 거래량·네이버) ── */
  const gapDanjiRows: GapDanjiRow[] = gRows.map((r, i) => {
    const fr = buildFinderRow("gap|" + gapPair + "|" + r.name + i, {
      sido: r.sido,
      sigungu: r.sg,
      dong: r.addr.split(" ").pop() || "",
      name: r.name,
      pyeong: parseInt(pairMeta.l) || undefined,
    });
    return {
      region: fr.region,
      dong: fr.dong,
      name: fr.name,
      households: fr.households,
      age: fr.age,
      smallPy: pairMeta.s,
      smallPrice: r.small.toFixed(1) + "억",
      largePy: pairMeta.l,
      largePrice: r.large.toFixed(1) + "억",
      gapAmt: r.amt.toFixed(1) + "억",
      gapPct: r.pct.toFixed(1) + "%",
      gapColor: gapColorOf(r.pct),
      volume: fr.volume,
      volBadge: fr.volBadge,
      naverUrl: fr.naverUrl,
      pairLabel: pairMeta.label,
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

      {/* 단지 테이블 — 두 평형 가격 강조 */}
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 12 }}>
        <span style={{ fontSize: 15, fontWeight: 800 }}>저평가 단지</span>
        <span style={{ fontSize: 12, color: "#9a9da2" }}>{pairMeta.label} 갭 상위 · 소형↔대형 실거래가와 갭</span>
      </div>
      <GapDanjiTable rows={gapDanjiRows} />

      <CTABanner variant="1c" />
    </div>
  );
}
