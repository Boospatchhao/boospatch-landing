"use client";

/** 거래량 — 전국 거래 흐름 + 급증·급감 발산 랭킹 + 바이럴 공유 카드 */
import { useLanding, regLabel, SIDO, SIGUNGU_NAMES } from "../LandingContext";
import { BUILDER, seedOf, rng } from "@/lib/landing/data";
import { RegionButton } from "../RegionModal";
import { SECPAD, segBase, segOn } from "../ui";
import { VolumeTrendChart } from "../charts";
import CTABanner from "../CTABanner";
import ShareCard from "../ShareCard";

const SEG_WRAP: React.CSSProperties = { display: "inline-flex", background: "#f0f2f6", padding: 3, borderRadius: 8, gap: 2 };

interface SurgeRow { name: string; detail: string; change: string; pct: string }

export default function VolumeTab() {
  const { state, set } = useLanding();
  const { volPeriod, surgeLevel, shareOpen } = state;

  /* ---- volume ---- */
  const volP: { k: "w" | "m" | "q"; l: string }[] = [{ k: "w", l: "주간" }, { k: "m", l: "월간" }, { k: "q", l: "분기" }];
  const sLvls: { k: "sido" | "sigungu" | "complex"; l: string }[] = [{ k: "sido", l: "시도" }, { k: "sigungu", l: "시군구" }, { k: "complex", l: "단지" }];
  const surgeLevelLabel = sLvls.find((l) => l.k === surgeLevel)!.l;

  const sSeed = seedOf(volPeriod + surgeLevel + regLabel(state, "volume"));
  const nameFor = (i: number, up: boolean): string => {
    const r = rng(sSeed + i * 13 + (up ? 0 : 500));
    if (surgeLevel === "sido") return SIDO[Math.floor(r() * SIDO.length)].name;
    if (surgeLevel === "sigungu") return SIGUNGU_NAMES.SEO.concat(SIGUNGU_NAMES.GG)[i % 18];
    return BUILDER[Math.floor(r() * BUILDER.length)] + ["시티", "파크", "센트럴", "포레온", "리버뷰"][i % 5];
  };
  const mkSurge = (up: boolean): SurgeRow[] =>
    Array.from({ length: 5 }, (_, i) => {
      const r = rng(sSeed + i * 29 + (up ? 7 : 77));
      const chg = (up ? 1 : -1) * (6 + r() * 18);
      const cnt = Math.round(8 + r() * 40);
      return {
        name: nameFor(i, up),
        detail: "거래 " + cnt + "건 · 직전 " + (cnt - Math.round(chg / 3)) + "건",
        change: (chg > 0 ? "+" : "") + chg.toFixed(1) + "%",
        pct: Math.min(100, Math.abs(chg) * 4.5) + "%",
      };
    });
  const surgeUp = mkSurge(true);
  const surgeDown = mkSurge(false);
  const shareRows = surgeUp.map((s, i) => ({ rank: i + 1, name: s.name, change: s.change }));

  return (
    <div className="bp-secpad" style={SECPAD}>
      {/* 헤더 */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.03em" }}>거래량</div>
          <div style={{ fontSize: 14, color: "#63666c", marginTop: 3 }}>이번 주 거래가 터진 단지는 어디인가?</div>
        </div>
        <button
          onClick={() => set({ shareOpen: true })}
          style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "#1a1e23", color: "#fff", border: "none", borderRadius: 8, padding: "10px 16px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5" /><path d="M12 15V3" /></svg>이미지 저장
        </button>
      </div>

      {/* 필터 바 */}
      <div className="hscroll" style={{ marginBottom: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, width: "max-content" }}>
          <div style={SEG_WRAP}>
            {volP.map((p) => (
              <button key={p.k} onClick={() => set({ volPeriod: p.k })} style={volPeriod === p.k ? segOn : segBase}>{p.l}</button>
            ))}
          </div>
          <span style={{ width: 1, height: 16, background: "#e4e6ea" }} />
          <RegionButton feat="volume" />
        </div>
      </div>

      {/* 전국 흐름 차트 */}
      <div style={{ background: "#fff", border: "1px solid #e4e6ea", borderRadius: 12, padding: "18px 20px", marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 4 }}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>전국 거래 흐름</span>
          <div style={{ display: "flex", gap: 12 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, color: "#63666c" }}><span style={{ width: 14, height: 2, background: "#06b281", display: "inline-block" }} />거래량</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, color: "#63666c" }}><span style={{ width: 14, height: 0, borderTop: "2px dashed #9a9da2", display: "inline-block" }} />역사적 평균</span>
          </div>
        </div>
        <VolumeTrendChart />
      </div>

      <CTABanner variant="1a" />

      {/* 급증 / 급감 발산 */}
      <div style={{ background: "#fff", border: "1px solid #e4e6ea", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", borderBottom: "1px solid #f0f2f6", flexWrap: "wrap", gap: 10 }}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>급증 · 급감 {surgeLevelLabel}</span>
          <div style={SEG_WRAP}>
            {sLvls.map((l) => (
              <button key={l.k} onClick={() => set({ surgeLevel: l.k })} style={surgeLevel === l.k ? segOn : segBase}>{l.l}</button>
            ))}
          </div>
        </div>
        <div className="bp-2col" style={{ gap: 0 }}>
          <div style={{ padding: "16px 18px", borderRight: "1px solid #f0f2f6" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#ec432c", marginBottom: 12 }}>급증 TOP</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              {surgeUp.map((s, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.name}</div>
                    <div className="num" style={{ fontSize: 10.5, color: "#9a9da2" }}>{s.detail}</div>
                  </div>
                  <div style={{ width: 96, display: "flex", alignItems: "center", gap: 6, justifyContent: "flex-end" }}>
                    <div style={{ flex: 1, height: 8, background: "#fdecea", borderRadius: 999, overflow: "hidden", display: "flex", justifyContent: "flex-end" }}>
                      <div style={{ width: s.pct, height: "100%", background: "#ec432c", borderRadius: 999 }} />
                    </div>
                    <span className="num" style={{ fontSize: 12, fontWeight: 800, color: "#ec432c", width: 44, textAlign: "right" }}>{s.change}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ padding: "16px 18px" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#2f6fe0", marginBottom: 12 }}>급감 TOP</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              {surgeDown.map((s, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.name}</div>
                    <div className="num" style={{ fontSize: 10.5, color: "#9a9da2" }}>{s.detail}</div>
                  </div>
                  <div style={{ width: 96, display: "flex", alignItems: "center", gap: 6, justifyContent: "flex-end" }}>
                    <div style={{ flex: 1, height: 8, background: "#e7f0fc", borderRadius: 999, overflow: "hidden", display: "flex", justifyContent: "flex-end" }}>
                      <div style={{ width: s.pct, height: "100%", background: "#2f6fe0", borderRadius: 999 }} />
                    </div>
                    <span className="num" style={{ fontSize: 12, fontWeight: 800, color: "#2f6fe0", width: 44, textAlign: "right" }}>{s.change}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 공유 카드 미리보기 */}
      {shareOpen && <ShareCard rows={shareRows} levelLabel={surgeLevelLabel} onClose={() => set({ shareOpen: false })} />}

      <CTABanner variant="1c" />
    </div>
  );
}
