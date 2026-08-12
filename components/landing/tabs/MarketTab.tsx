"use client";

/** 시황 허브 (현장지수 통합) — 지도 드릴다운 + 5개 지표 하위탭 + 랭킹 + 트렌드 + 단지 근거 */
import { useLanding } from "../LandingContext";
import {
  SIDO, SIGUNGU_NAMES, METRICS, SUB_ORDER, BUILDER, DONG_POOL,
  currentItems, sigunguValue, heat, heatColor, fmtMetric, deltaColor, seedOf, rng, type MetricKey, type LevelItem,
} from "@/lib/landing/data";
import { useSigunguGeo } from "@/lib/landing/useSigunguGeo";
import { SECPAD, Seg, InfoDot } from "../ui";
import TempMap from "../TempMap";
import SigunguMap from "../SigunguMap";
import { TrendChart } from "../charts";
import CTABanner from "../CTABanner";

export default function MarketTab() {
  const { state, selectSub, set, drill, crumbTo } = useLanding();
  const metric = state.sub;
  const M = METRICS[metric];
  const path = state.path;
  const isNation = path.length === 0;

  /* 시군구 레벨(path=[시도])에서만 실제 시군구 지도 로드 */
  const sidoLevel = path.length === 1;
  const sidoDef = sidoLevel ? SIDO.find((s) => s.name === path[0]) ?? null : null;
  const sigunguGeo = useSigunguGeo(sidoLevel ? path[0] : null);
  const showSigunguMap = sidoLevel && !!sidoDef && !!sigunguGeo;

  /* 판정 한 줄 */
  const hottest = [...SIDO].sort((a, b) => heat("field", b.field) - heat("field", a.field))[0];
  const hotSg = (SIGUNGU_NAMES[hottest.key] || ["-"])[0];

  /* 지표 카드 (하위탭 스위처) */
  const subCards = SUB_ORDER.map((k) => {
    const m = METRICS[k];
    const on = metric === k;
    const avg = SIDO.reduce((a, s) => a + s[k], 0) / SIDO.length;
    const r = rng(seedOf(k) * 7);
    const sp: number[] = []; let v = avg;
    for (let i = 0; i < 8; i++) { v += (r() - 0.45) * (k === "field" ? 4 : 1); sp.push(v); }
    const lo = Math.min(...sp), hi = Math.max(...sp), rr = hi - lo || 1;
    const spark = sp.map((val, i) => `${(i * (56 / 7)).toFixed(0)},${(18 - ((val - lo) / rr) * 16).toFixed(1)}`).join(" ");
    return {
      k, label: m.label, star: !!m.star, on,
      value: k === "field" ? Math.round(avg) + "점" : fmtMetric(k, avg) + m.unit,
      delta: k === "field" ? "전주 +2" : "전국 평균",
      spark, sparkColor: on ? "#06b281" : "#c3c6cb",
    };
  });

  /* 브레드크럼 */
  const crumbLabels = ["전국", ...path];

  /* 지도/타일 아이템 + 랭킹 — 시군구 지도 로드 시 지도와 동일한 전체 시군구 집합 사용 */
  const items: LevelItem[] = showSigunguMap
    ? sigunguGeo!.features.map((f) => {
        const nm = (f.properties?.name as string) || "";
        return { key: sidoDef!.key + ":" + nm, name: nm, val: sigunguValue(sidoDef!.key, nm, metric), parentSido: sidoDef!.name };
      })
    : currentItems(path, metric);
  const tiles = isNation ? [] : items.map((it) => {
    const h = heat(metric, it.val);
    const fill = heatColor(h);
    const dark = Math.abs(h) > 0.62;
    return {
      key: it.key, name: it.name, val: fmtMetric(metric, it.val) + M.unit, fill, fg: dark ? "#fff" : "#1a1e23",
      valFg: dark ? "rgba(255,255,255,.95)" : M.hot === "high" ? "#1a1e23" : h >= 0 ? "#ec432c" : "#2f6fe0",
      drillable: path.length < 2, onSelect: () => (path.length < 2 ? drill(it.name) : undefined),
    };
  });
  const sorted = [...items].sort((a, b) => heat(metric, b.val) - heat(metric, a.val));
  const medal = ["#ec432c", "#f2803c", "#f2b01e"];
  const rankTitle = (isNation ? "시도" : path.length === 1 ? "시군구" : "읍면동") + " · " + M.rankTitle;
  const ranking = sorted.map((it, i) => {
    const h = heat(metric, it.val);
    const top = i < 3;
    return {
      key: it.key, rank: i + 1, top, dot: heatColor(h), name: it.name, weight: top ? 700 : 500,
      delta: fmtMetric(metric, it.val) + M.unit,
      deltaColor: M.hot === "high" ? "#31353a" : deltaColor(metric === "price" || metric === "volume" ? it.val : -it.val),
      rankStyle: top
        ? { width: 20, height: 20, borderRadius: 999, background: medal[i], color: "#fff", fontSize: 11, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 } as React.CSSProperties
        : { width: 20, textAlign: "center", fontSize: 12, fontWeight: 700, color: "#9a9da2", flexShrink: 0 } as React.CSSProperties,
      onSelect: () => (path.length < 2 ? drill(it.name) : undefined),
    };
  });

  /* 단지 근거 패널 (읍면동 레벨) */
  let complexPanel: { title: string; sub: string; rows: ComplexRow[] } | null = null;
  if (path.length === 2) {
    const r = rng(seedOf(path.join() + metric));
    const rows: ComplexRow[] = Array.from({ length: 4 }, (_, i) => {
      const nm = BUILDER[Math.floor(r() * BUILDER.length)] + ["1차", "센트럴", "파크", "더퍼스트"][i % 4];
      const from = 30 + Math.floor(r() * 30), to = Math.round(from * (0.6 + r() * 0.25));
      const ask = 2 + r() * 4, deals = 4 + Math.floor(r() * 8), dealsPrev = deals - Math.floor(r() * 5);
      const fld = Math.round(40 + r() * 55);
      return {
        name: nm, addr: path[1] + " " + DONG_POOL[i % DONG_POOL.length],
        signals: [
          { k: "매물수", v: `${from}→${to}`, c: "#ec432c" },
          { k: "호가", v: `+${ask.toFixed(1)}%`, c: "#06b281" },
          { k: "당월 거래", v: `${deals}건 (+${deals - dealsPrev})`, c: "#06b281" },
        ],
        gaugePct: fld + "%", gaugeColor: heatColor(heat("field", fld)), gaugeLabel: fld + "점",
      };
    });
    complexPanel = metric === "field"
      ? { title: "뜨거운 이유 · 단지 근거 3종", sub: `${path[1]} — 매물 감소 · 호가 상승 · 거래 증가 단지`, rows }
      : { title: "단지 레벨 상세", sub: `${path[1]} — 상승·거래 증가 단지`, rows };
  }

  const region = path.length ? path[path.length - 1] : "전국";
  const trendTitle = region + " · " + M.label + " 추이";
  const trendSub = metric === "volume" ? "2023~현재 · 역사적 평균 기준선" : metric === "listings" ? "2023~현재 · 매매·전세·월세" : "2023~현재 자체 데이터";
  const trendLegend = metric === "listings"
    ? [{ color: "#06b281", label: "매매" }, { color: "#2f6fe0", label: "전세" }, { color: "#8d63e9", label: "월세" }]
    : [{ color: "#06b281", label: M.label }];
  const hotHint = M.hot === "high" ? "(높을수록 뜨거움)" : M.hot === "up" ? "(증가=뜨거움)" : "(감소=뜨거움)";

  return (
    <div className="bp-secpad" style={SECPAD}>
      {/* 판정 한 줄 */}
      <div className="bp-verdict" style={{ display: "flex", alignItems: "center", gap: 16, background: "#1a1e23", borderRadius: 14, padding: "16px 22px", color: "#fff" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11, flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: 24, lineHeight: 1 }}>📈</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: "-.02em" }}>전국 매매 상승 전환 · 매물 감소세</div>
            <div style={{ fontSize: 12.5, color: "rgba(255,255,255,.6)", marginTop: 2 }}>KB 주간 +0.05% · 부동산원 +0.02% · 거래량 전주 대비 +3%</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <span style={{ fontSize: 11, color: "rgba(255,255,255,.5)" }}>가장 뜨거운 곳</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0, whiteSpace: "nowrap", background: "rgba(236,67,44,.18)", border: "1px solid rgba(236,67,44,.4)", color: "#ff8f7d", fontSize: 13, fontWeight: 800, padding: "5px 12px", borderRadius: 999 }}>
            <span style={{ width: 7, height: 7, borderRadius: 999, background: "#ec432c", flexShrink: 0 }} />{hottest.name + " " + hotSg}
          </span>
        </div>
      </div>

      {/* 핵심 질문 */}
      <div style={{ margin: "22px 0 14px" }}>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-.03em" }}>시황</div>
        <div style={{ fontSize: 14, color: "#63666c", marginTop: 3 }}>지금 시장, 어디가 뜨겁고 왜 뜨거운가?</div>
      </div>

      {/* 지표 카드 = 하위탭 스위처 */}
      <div className="bp-cardrow" style={{ marginBottom: 20 }}>
        {subCards.map((c) => (
          <button
            key={c.k}
            onClick={() => selectSub(c.k as MetricKey)}
            style={{ textAlign: "left", flex: 1, minWidth: 0, background: c.on ? "#fff" : "#fcfdfe", border: c.on ? "2px solid #06b281" : "1px solid #e4e6ea", borderRadius: 12, padding: "14px 15px", boxShadow: c.on ? "0 4px 10px rgba(6,178,129,.1)" : "none", cursor: "pointer" }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 9 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 700, color: c.on ? "#18997d" : "#63666c" }}>
                {c.star && <span style={{ color: "#f2b01e", fontSize: 11 }}>★</span>}{c.label}
              </span>
              {c.star && <span style={{ fontSize: 9, fontWeight: 800, color: "#fff", background: "#ec432c", padding: "1px 5px", borderRadius: 4 }}>NEW</span>}
            </div>
            <div className="num" style={{ fontSize: 21, fontWeight: 800, letterSpacing: "-.02em", color: "#1a1e23" }}>{c.value}</div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 5 }}>
              <span className="num" style={{ fontSize: 11.5, fontWeight: 700, color: "#9a9da2" }}>{c.delta}</span>
              <svg viewBox="0 0 56 20" style={{ width: 56, height: 18, flexShrink: 0 }}><polyline points={c.spark} fill="none" stroke={c.sparkColor} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" /></svg>
            </div>
          </button>
        ))}
      </div>

      {/* MapDrillDown */}
      <div style={{ background: "#fff", border: "1px solid #e4e6ea", borderRadius: 16, overflow: "hidden" }}>
        {/* head */}
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #f0f2f6", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {crumbLabels.map((c, i) => {
              const last = i === crumbLabels.length - 1;
              return (
                <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <button onClick={() => crumbTo(i)} style={{ background: "none", border: "none", padding: "2px 4px", fontSize: 13, fontWeight: last ? 800 : 600, color: last ? "#1a1e23" : "#18997d", cursor: "pointer" }}>{c}</button>
                  {!last && <span style={{ color: "#c3c6cb", fontSize: 13 }}>›</span>}
                </span>
              );
            })}
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, marginLeft: 6, fontSize: 11, color: "#9a9da2" }}>
              <InfoDot title={M.info} />{M.label}
            </span>
          </div>
          <div className="hscroll" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {metric === "price" && <Seg options={[{ k: "kb", l: "KB" }, { k: "reb", l: "부동산원" }]} value={state.source} onChange={(k) => set({ source: k })} />}
            {metric === "listings" && <Seg options={[{ k: "sale", l: "매매" }, { k: "jeonse", l: "전세" }, { k: "wolse", l: "월세" }]} value={state.listType} onChange={(k) => set({ listType: k })} />}
          </div>
        </div>

        <div className="bp-mapgrid" style={{ padding: "18px 20px" }}>
          {/* map / tiles */}
          <div style={{ minWidth: 0 }}>
            {isNation ? (
              <div style={{ background: "#f8f9fc", border: "1px solid #f0f2f6", borderRadius: 12, padding: 8 }}>
                <TempMap metric={metric} onDrill={(name) => drill(name)} />
              </div>
            ) : showSigunguMap ? (
              <div style={{ background: "#f8f9fc", border: "1px solid #f0f2f6", borderRadius: 12, padding: 8 }}>
                <SigunguMap fc={sigunguGeo!} sidoKey={sidoDef!.key} metric={metric} onDrill={(name) => drill(name)} />
              </div>
            ) : sidoLevel ? (
              // 시군구 지도 로딩 중 — 지도 높이만큼 스켈레톤으로 예약(레이아웃 점프 방지)
              <div className="skel" style={{ width: "100%", aspectRatio: "400 / 460", borderRadius: 12 }} />
            ) : (
              <div className="bp-tiles">
                {tiles.map((t) => (
                  <button key={t.key} onClick={t.onSelect} style={{ textAlign: "left", background: t.fill, border: "1px solid #e4e6ea", borderRadius: 10, padding: "12px 13px", cursor: t.drillable ? "pointer" : "default", transition: "filter .12s" }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: t.fg, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.name}</div>
                    <div className="num" style={{ fontSize: 14, fontWeight: 800, color: t.valFg, marginTop: 6 }}>{t.val}</div>
                  </button>
                ))}
              </div>
            )}
            {/* temperature legend */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, padding: "0 2px" }}>
              <span style={{ fontSize: 10, color: "#9a9da2" }}>차가움</span>
              <div style={{ flex: 1, height: 7, borderRadius: 999, background: "linear-gradient(90deg,#2f6fe0,#eef1f5,#ec432c)" }} />
              <span style={{ fontSize: 10, color: "#9a9da2" }}>뜨거움</span>
              <span style={{ fontSize: 10, color: "#c3c6cb", marginLeft: 4 }}>{hotHint}</span>
            </div>
          </div>

          {/* ranking — 좌측 지도 영역과 높이 정렬:
              래퍼는 절대배치 자식만 담아 고유 높이가 0 → 지도(좌측)가 그리드 행 높이를 결정,
              래퍼는 stretch로 지도 높이만큼 늘어나고 내부가 그 높이를 채우며 넘치면 스크롤 */}
          <div style={{ position: "relative", minHeight: 320 }}>
            <div style={{ position: "absolute", inset: 0, background: "#fff", border: "1px solid #e4e6ea", borderRadius: 12, overflow: "hidden", display: "flex", flexDirection: "column" }}>
              <div style={{ padding: "12px 15px", borderBottom: "1px solid #f0f2f6", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 700 }}>{rankTitle}</span>
                <span style={{ fontSize: 10, color: "#9a9da2" }}>{M.unit}</span>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
                {ranking.map((r) => (
                  <button key={r.key} onClick={r.onSelect} style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "9px 15px", border: "none", background: "none", borderBottom: "1px solid #f6f7f9", textAlign: "left", cursor: r.rank ? "pointer" : "default" }}>
                    <span className="num" style={r.rankStyle}>{r.rank}</span>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: r.dot, flexShrink: 0 }} />
                    <span style={{ flex: 1, fontSize: 13, fontWeight: r.weight, color: "#31353a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.name}</span>
                    <span className="num" style={{ fontSize: 12.5, fontWeight: 700, color: r.deltaColor, whiteSpace: "nowrap" }}>{r.delta}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div style={{ padding: "0 20px" }}><CTABanner variant="1a" /></div>

        {/* trend */}
        <div style={{ borderTop: "1px solid #f0f2f6", padding: "18px 20px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 6 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{trendTitle}</div>
              <div style={{ fontSize: 11.5, color: "#9a9da2", marginTop: 2 }}>{trendSub}</div>
            </div>
            <div className="hscroll" style={{ display: "flex", gap: 12 }}>
              {trendLegend.map((l) => (
                <span key={l.label} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, color: "#63666c", whiteSpace: "nowrap" }}>
                  <span style={{ width: 14, height: 2, background: l.color, display: "inline-block", borderRadius: 2 }} />{l.label}
                </span>
              ))}
            </div>
          </div>
          <TrendChart region={region} metric={metric} />
        </div>

        {/* complex panel */}
        {complexPanel && (
          <div style={{ borderTop: "1px solid #f0f2f6", padding: "18px 20px", background: "#fcfdfe" }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{complexPanel.title}</div>
            <div style={{ fontSize: 11.5, color: "#9a9da2", marginBottom: 14 }}>{complexPanel.sub}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {complexPanel.rows.map((c, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 14, background: "#fff", border: "1px solid #eef1f5", borderRadius: 10, padding: "12px 14px", flexWrap: "wrap" }}>
                  <div style={{ minWidth: 150, flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: "#1a1e23" }}>{c.name}</div>
                    <div style={{ fontSize: 11, color: "#b7babe", marginTop: 2 }}>{c.addr}</div>
                  </div>
                  {c.signals.map((s, j) => (
                    <div key={j} style={{ textAlign: "right", minWidth: 74 }}>
                      <div style={{ fontSize: 10, color: "#9a9da2" }}>{s.k}</div>
                      <div className="num" style={{ fontSize: 13, fontWeight: 800, color: s.c }}>{s.v}</div>
                    </div>
                  ))}
                  <div style={{ width: 64, flexShrink: 0 }}>
                    <div style={{ height: 6, background: "#f0f2f6", borderRadius: 999, overflow: "hidden" }}>
                      <div style={{ width: c.gaugePct, height: "100%", background: c.gaugeColor, borderRadius: 999 }} />
                    </div>
                    <div className="num" style={{ fontSize: 10, color: "#9a9da2", textAlign: "right", marginTop: 3 }}>{c.gaugeLabel}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <CTABanner variant="1c" />
    </div>
  );
}

interface ComplexRow {
  name: string; addr: string;
  signals: { k: string; v: string; c: string }[];
  gaugePct: string; gaugeColor: string; gaugeLabel: string;
}
