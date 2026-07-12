"use client";

/** #daily 실거래 분석 — 신고가·반등 데일리 리포트 (기획서 §2 daily) */
import { useLanding, regLabel } from "../LandingContext";
import { RegionButton } from "../RegionModal";
import { SECPAD, segBase, segOn, Verdict } from "../ui";
import CTABanner from "../CTABanner";
import { BUILDER, DONG_POOL, seedOf, rng } from "@/lib/landing/data";

const dSubs = [
  { k: "high", l: "신고가" },
  { k: "region", l: "지역현황" },
  { k: "rebound", l: "반등거래" },
] as const;
const dTrades = [
  { k: "sale", l: "매매" },
  { k: "jeonse", l: "전세" },
] as const;

const segWrap: React.CSSProperties = { display: "inline-flex", background: "#f0f2f6", padding: 3, borderRadius: 8, gap: 2 };
const divider: React.CSSProperties = { width: 1, height: 16, background: "#e4e6ea" };

const NAME_SUFFIX = ["", "파크", "센트럴", "리버뷰", "포레"];
const ADDR_SIDO = ["서울 성동구", "경기 성남시", "인천 연수구", "서울 마포구"];
const SPECS = ["84㎡·15층", "59㎡·8층", "114㎡·22층", "74㎡·11층"];

interface DailyRow {
  name: string;
  addr: string;
  price: string;
  badge: string;
  badgeStyle: React.CSSProperties;
  spec: string;
  path: string;
  avgPath: string;
  dotX: string;
  dotY: string;
  dotColor: string;
}

export default function DailyTab() {
  const { state, set } = useLanding();

  const dailyMetricHead =
    state.dailySub === "high" ? "신고가 갱신폭" : state.dailySub === "rebound" ? "반등 신호" : "3개월 변동";

  const dSeed = seedOf(state.dailySub + state.dailyTrade + regLabel(state, "daily"));
  const dailyRows: DailyRow[] = Array.from({ length: 8 }, (_, i) => {
    const r = rng(dSeed + i * 23);
    const nm = BUILDER[Math.floor(r() * BUILDER.length)] + NAME_SUFFIX[i % 5];
    const price = 6 + r() * 45;
    const up = 2 + r() * 6;
    const badge =
      state.dailySub === "high"
        ? `+${up.toFixed(1)}% 신고가`
        : state.dailySub === "rebound"
          ? "18개월 이평 돌파"
          : `+${(up / 2).toFixed(1)}%`;
    const badgeStyle: React.CSSProperties =
      state.dailySub === "rebound"
        ? { fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: "#f3eefe", color: "#8d63e9", whiteSpace: "nowrap" }
        : { fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: "#fdecea", color: "#ec432c", whiteSpace: "nowrap" };
    const sp: number[] = [];
    let v = price * 0.8;
    for (let j = 0; j < 12; j++) {
      v += v * ((r() - 0.4) * 0.03);
      sp.push(v);
    }
    sp[11] = price;
    const avg = sp.reduce((a, b) => a + b, 0) / sp.length;
    const lo = Math.min(...sp, avg);
    const hi = Math.max(...sp, avg);
    const rr = hi - lo || 1;
    const X = (k: number) => 6 + k * (118 / 11);
    const Y = (val: number) => 36 - ((val - lo) / rr) * 30;
    return {
      name: nm,
      addr: ADDR_SIDO[i % 4] + " " + DONG_POOL[i % DONG_POOL.length],
      price: price.toFixed(1) + "억",
      badge,
      badgeStyle,
      spec: SPECS[i % 4],
      path: sp.map((val, k) => `${X(k).toFixed(0)},${Y(val).toFixed(1)}`).join(" "),
      avgPath: `6,${Y(avg).toFixed(1)} 124,${Y(avg).toFixed(1)}`,
      dotX: X(11).toFixed(0),
      dotY: Y(sp[11]).toFixed(1),
      dotColor: state.dailySub === "rebound" ? "#8d63e9" : "#ec432c",
    };
  });

  return (
    <div className="bp-secpad" style={SECPAD}>
      {/* 헤더 */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.03em" }}>실거래 분석</div>
          <div style={{ fontSize: 14, color: "#63666c", marginTop: 3 }}>오늘 어디서 신고가·반등이 나왔나?</div>
        </div>
        <span style={{ fontSize: 11, color: "#9a9da2", whiteSpace: "nowrap" }}>업데이트 07.12 09시</span>
      </div>

      {/* 판정바 */}
      <Verdict
        icon="🔥"
        head="오늘 신고가 128건 · 반등거래 41건"
        sub="최고 갱신폭 서울 성동구 +6.8% · 매매 기준"
      />

      {/* 필터바 */}
      <div className="hscroll" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, width: "max-content" }}>
          <div style={segWrap}>
            {dSubs.map((s) => (
              <button key={s.k} onClick={() => set({ dailySub: s.k })} style={state.dailySub === s.k ? segOn : segBase}>
                {s.l}
              </button>
            ))}
          </div>
          <span style={divider} />
          <div style={segWrap}>
            {dTrades.map((s) => (
              <button key={s.k} onClick={() => set({ dailyTrade: s.k })} style={state.dailyTrade === s.k ? segOn : segBase}>
                {s.l}
              </button>
            ))}
          </div>
          <span style={divider} />
          <RegionButton feat="daily" />
        </div>
      </div>

      <CTABanner variant="1a" />

      {/* 데이터 테이블 */}
      <div style={{ border: "1px solid #e4e6ea", borderRadius: 12, overflow: "hidden", background: "#fff" }}>
        {/* 데스크탑 */}
        <div className="bp-hide-m hscroll">
          <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", minWidth: 820, fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#f8f9fc" }}>
                <th style={{ padding: "11px 16px", textAlign: "left", fontSize: 12, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea" }}>단지명 · 위치</th>
                <th style={{ padding: "11px 14px", textAlign: "right", fontSize: 12, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea" }}>거래가</th>
                <th style={{ padding: "11px 14px", textAlign: "center", fontSize: 12, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea" }}>{dailyMetricHead}</th>
                <th style={{ padding: "11px 14px", textAlign: "right", fontSize: 12, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea" }}>전용 · 층</th>
                <th style={{ padding: "11px 16px", textAlign: "center", fontSize: 12, fontWeight: 700, color: "#63666c", borderBottom: "1px solid #e4e6ea" }}>18개월 추이</th>
              </tr>
            </thead>
            <tbody>
              {dailyRows.map((r, i) => (
                <tr key={i}>
                  <td style={{ padding: "12px 16px", borderBottom: "1px solid #f0f2f6", whiteSpace: "nowrap" }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: "#1a1e23" }}>{r.name}</span>
                    <div style={{ fontSize: 11, color: "#b7babe", marginTop: 2 }}>{r.addr}</div>
                  </td>
                  <td className="num" style={{ padding: "12px 14px", borderBottom: "1px solid #f0f2f6", textAlign: "right", fontWeight: 700 }}>{r.price}</td>
                  <td style={{ padding: "12px 14px", borderBottom: "1px solid #f0f2f6", textAlign: "center" }}>
                    <span style={r.badgeStyle}>{r.badge}</span>
                  </td>
                  <td className="num" style={{ padding: "12px 14px", borderBottom: "1px solid #f0f2f6", textAlign: "right", color: "#63666c", whiteSpace: "nowrap" }}>{r.spec}</td>
                  <td style={{ padding: "8px 16px", borderBottom: "1px solid #f0f2f6" }}>
                    <svg viewBox="0 0 130 40" style={{ width: 130, height: 36, display: "block", margin: "0 auto" }}>
                      <polyline points={r.avgPath} fill="none" stroke="#c3c6cb" strokeWidth="1.4" strokeDasharray="3 3" />
                      <polyline points={r.path} fill="none" stroke="#06b281" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      <circle cx={r.dotX} cy={r.dotY} r="2.8" fill={r.dotColor} />
                    </svg>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 모바일 */}
        <div className="bp-only-m" style={{ display: "none", flexDirection: "column" }}>
          {dailyRows.map((r, i) => (
            <div key={i} style={{ padding: "14px 16px", borderBottom: "1px solid #f0f2f6" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>{r.name}</div>
                  <div style={{ fontSize: 11, color: "#b7babe", marginTop: 2 }}>{r.addr}</div>
                </div>
                <span style={r.badgeStyle}>{r.badge}</span>
              </div>
              <div style={{ display: "flex", gap: 18, marginTop: 10 }}>
                <div>
                  <div style={{ fontSize: 10, color: "#9a9da2" }}>거래가</div>
                  <div className="num" style={{ fontSize: 14, fontWeight: 700 }}>{r.price}</div>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: "#9a9da2" }}>전용·층</div>
                  <div className="num" style={{ fontSize: 14, fontWeight: 700 }}>{r.spec}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <CTABanner variant="1c" />
    </div>
  );
}
