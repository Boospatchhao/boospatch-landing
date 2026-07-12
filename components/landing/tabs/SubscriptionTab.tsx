"use client";

/** 청약 분석 탭 — 안전마진 판정 · 평형별 · 분양일정 (「부스패치 랜딩.dc.html」 #subscription 이식) */
import { useLanding } from "../LandingContext";
import { SECPAD, chipBase, chipOn } from "../ui";
import CTABanner from "../CTABanner";
import { seedOf, rng } from "@/lib/landing/data";

interface SubDef {
  name: string;
  addr: string;
  schedule: string;
  margin: number;
  near: number;
}

const SUBS: SubDef[] = [
  { name: "과천 지식정보타운 린", addr: "경기 과천시 갈현동", schedule: "특별공급 2026.07.15~", margin: 1.8, near: 0.92 },
  { name: "서울 마포 자이힐스", addr: "서울 마포구 아현동", schedule: "1순위 2026.07.22~", margin: 2.4, near: 1.05 },
  { name: "인천 검단 파라곤", addr: "인천 서구 원당동", schedule: "특별공급 2026.07.18~", margin: 0.6, near: 0.42 },
];

const th = {
  padding: "11px 14px",
  textAlign: "right",
  fontSize: 12,
  fontWeight: 700,
  color: "#63666c",
  borderBottom: "1px solid #e4e6ea",
} as const;

export default function SubscriptionTab() {
  const { state, set } = useLanding();
  const subProject = state.subProject;

  const sd = SUBS[subProject] || SUBS[0];
  const marginColor = sd.margin > 0 ? "#06b281" : "#ec432c";
  const marginLabel = (sd.margin > 0 ? "+" : "") + sd.margin.toFixed(1) + "억";

  // 결정론적 seed (원형 로직 유지)
  const sr = rng(seedOf(sd.name));
  void sr;

  const pys = ["59㎡", "74㎡", "84㎡", "114㎡"];
  const factors = [25, 31, 34, 46];
  const subTypes = pys.map((py, i) => {
    const ppa = sd.near * (0.82 + i * 0.02);
    const price = (ppa * factors[i]) / 10;
    const near = sd.near * (1 + 0.02 * i);
    const margin = ((near - ppa) * factors[i]) / 10;
    return {
      py,
      price: price.toFixed(1) + "억",
      ppa: ppa.toFixed(2) + "억",
      nearPpa: near.toFixed(2) + "억",
      margin: (margin > 0 ? "+" : "") + margin.toFixed(1) + "억",
      marginColor: margin > 0 ? "#06b281" : "#ec432c",
    };
  });

  const tlSteps = ["모집공고", "특별공급", "1순위", "당첨발표", "계약"];
  const subTimeline = tlSteps.map((label, i) => {
    const done = i < 2;
    const cur = i === 2;
    return {
      label,
      date: "07." + (10 + i * 3),
      dotColor: done ? "#06b281" : cur ? "#1a1e23" : "#d5d8dc",
      lineColor: i < tlSteps.length - 1 ? (done ? "#06b281" : "#eceef2") : "transparent",
      textColor: done || cur ? "#1a1e23" : "#9a9da2",
    };
  });

  return (
    <div className="bp-secpad" style={SECPAD}>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.03em" }}>청약 분석</div>
        <div style={{ fontSize: 14, color: "#63666c", marginTop: 3 }}>이 청약, 들어갈 만한가?</div>
      </div>

      <div className="hscroll" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 6, width: "max-content" }}>
          {SUBS.map((p, i) => (
            <button key={p.name} onClick={() => set({ subProject: i })} style={subProject === i ? chipOn : chipBase}>
              {p.name}
            </button>
          ))}
        </div>
      </div>

      <CTABanner variant="1a" />

      <div style={{ background: "#fff", border: "1px solid #e4e6ea", borderRadius: 14, overflow: "hidden" }}>
        {/* header w/ verdict */}
        <div
          style={{
            padding: "20px 24px",
            borderBottom: "1px solid #f0f2f6",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 14,
          }}
        >
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>{sd.name}</div>
            <div style={{ fontSize: 12, color: "#9a9da2", marginTop: 3 }}>
              {sd.addr} · {sd.schedule}
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 11, color: "#9a9da2", marginBottom: 2 }}>안전마진 판정</div>
            <div className="num" style={{ fontSize: 24, fontWeight: 800, color: marginColor }}>
              {marginLabel}
            </div>
          </div>
        </div>

        {/* 평형별 테이블 */}
        <div className="hscroll">
          <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", minWidth: 640, fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#f8f9fc" }}>
                <th style={{ ...th, padding: "11px 16px", textAlign: "left" }}>평형</th>
                <th style={th}>분양가</th>
                <th style={th}>분양 평단가</th>
                <th style={th}>인근 평단가</th>
                <th style={{ ...th, padding: "11px 16px" }}>안전마진</th>
              </tr>
            </thead>
            <tbody>
              {subTypes.map((t) => (
                <tr key={t.py}>
                  <td style={{ padding: "12px 16px", borderBottom: "1px solid #f0f2f6", fontWeight: 700 }}>{t.py}</td>
                  <td className="num" style={{ padding: "12px 14px", borderBottom: "1px solid #f0f2f6", textAlign: "right", fontWeight: 700 }}>
                    {t.price}
                  </td>
                  <td className="num" style={{ padding: "12px 14px", borderBottom: "1px solid #f0f2f6", textAlign: "right" }}>
                    {t.ppa}
                  </td>
                  <td className="num" style={{ padding: "12px 14px", borderBottom: "1px solid #f0f2f6", textAlign: "right", color: "#63666c" }}>
                    {t.nearPpa}
                  </td>
                  <td
                    className="num"
                    style={{ padding: "12px 16px", borderBottom: "1px solid #f0f2f6", textAlign: "right", fontWeight: 800, color: t.marginColor }}
                  >
                    {t.margin}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 분양일정 타임라인 */}
        <div style={{ padding: "20px 24px" }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 16 }}>분양 일정</div>
          <div className="hscroll">
            <div style={{ display: "flex", gap: 0, width: "max-content", minWidth: "100%" }}>
              {subTimeline.map((t) => (
                <div
                  key={t.label}
                  style={{ flex: 1, minWidth: 96, display: "flex", flexDirection: "column", alignItems: "center", position: "relative" }}
                >
                  <div style={{ width: "100%", height: 2, background: t.lineColor, position: "absolute", top: 6, left: "50%" }} />
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 999,
                      background: t.dotColor,
                      border: "3px solid #fff",
                      boxShadow: `0 0 0 1px ${t.dotColor}`,
                      zIndex: 1,
                    }}
                  />
                  <span style={{ fontSize: 11, fontWeight: 700, marginTop: 8, color: t.textColor }}>{t.label}</span>
                  <span className="num" style={{ fontSize: 10, color: "#9a9da2", marginTop: 2 }}>
                    {t.date}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <CTABanner variant="1c" />
    </div>
  );
}
