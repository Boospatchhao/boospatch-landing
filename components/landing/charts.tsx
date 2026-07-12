"use client";

/** 시황·거래량·비교 트렌드 차트 — SVG 직접 렌더 (결정론적, recharts 미사용, 경량) */
import { rng, seedOf, regionField, type MetricKey } from "@/lib/landing/data";

const AXIS = "#f0f2f6", TICK = "#b7babe";
const F = "Pretendard Variable";

/* ─────────────── 시황 트렌드 ─────────────── */
export function TrendChart({ region, metric }: { region: string; metric: MetricKey }) {
  const multi = metric === "listings";
  const lines: [string, string][] = multi
    ? [["sale", "#06b281"], ["jeonse", "#2f6fe0"], ["wolse", "#8d63e9"]]
    : [[metric, "#06b281"]];
  const W = 760, H = 210, pad = { t: 16, r: 14, b: 24, l: 38 }, iw = W - pad.l - pad.r, ih = H - pad.t - pad.b, N = 52;
  const seed = seedOf(region + metric);
  const mk = (off: number) => {
    const r = rng(seed + off);
    const base = metric === "field" ? regionField(region) : metric === "listings" ? 100 : metric === "urgent" ? 3 : 100;
    const out: number[] = []; let v = base;
    const drift = metric === "listings" ? -0.12 : metric === "volume" ? 0.05 : 0.02;
    for (let i = 0; i < N; i++) { v += drift + (r() - 0.5) * (metric === "urgent" ? 0.2 : 1.4); out.push(v); }
    return out;
  };
  const seriesArr = lines.map((_, i) => mk(i * 17));
  let lo = Infinity, hi = -Infinity;
  seriesArr.forEach((s) => s.forEach((v) => { if (v < lo) lo = v; if (v > hi) hi = v; }));
  const baseline = metric === "volume" ? seriesArr[0].reduce((a, b) => a + b, 0) / N : null;
  const padY = (hi - lo) * 0.15 || 1; lo -= padY; hi += padY;
  const X = (i: number) => pad.l + (iw * i) / (N - 1);
  const Y = (v: number) => pad.t + ih * (1 - (v - lo) / (hi - lo));

  const els: React.ReactNode[] = [];
  for (let g = 0; g <= 4; g++) {
    const y = pad.t + (ih * g) / 4;
    els.push(<line key={`gl${g}`} x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke={AXIS} strokeWidth={1} />);
    els.push(<text key={`gt${g}`} x={pad.l - 6} y={y + 3} textAnchor="end" fontSize={9.5} fill={TICK} fontFamily={F}>{(hi - ((hi - lo) * g) / 4).toFixed(metric === "urgent" ? 1 : 0)}</text>);
  }
  for (let k = 0; k <= 3; k++) {
    const i = Math.round(((N - 1) * k) / 3);
    els.push(<text key={`xt${k}`} x={X(i)} y={H - 7} textAnchor="middle" fontSize={9.5} fill={TICK} fontFamily={F}>{2023 + k}</text>);
  }
  if (baseline != null) {
    const by = Y(baseline);
    els.push(<line key="base" x1={pad.l} x2={W - pad.r} y1={by} y2={by} stroke="#9a9da2" strokeWidth={1.4} strokeDasharray="5 4" />);
    els.push(<text key="baset" x={W - pad.r} y={by - 5} textAnchor="end" fontSize={9.5} fill="#9a9da2" fontFamily={F}>평균</text>);
  }
  lines.forEach((l, idx) => {
    const s = seriesArr[idx]; const pts = s.map((v, i) => [X(i), Y(v)] as [number, number]);
    if (idx === 0 && !multi) {
      els.push(<path key={`area${idx}`} d={`M ${X(0)} ${Y(lo)} L ${pts.map((p) => p.join(" ")).join(" L ")} L ${X(N - 1)} ${Y(lo)} Z`} fill={l[1]} fillOpacity={0.08} />);
    }
    els.push(<path key={`ln${idx}`} d={`M ${pts.map((p) => p.join(" ")).join(" L ")}`} fill="none" stroke={l[1]} strokeWidth={2} strokeLinejoin="round" />);
    const last = pts[pts.length - 1];
    els.push(<circle key={`dot${idx}`} cx={last[0]} cy={last[1]} r={3.5} fill={l[1]} stroke="#fff" strokeWidth={2} />);
  });
  return <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", marginTop: 6 }}>{els}</svg>;
}

/* ─────────────── 거래량 전국 흐름 ─────────────── */
export function VolumeTrendChart() {
  const W = 1120, H = 220, pad = { t: 16, r: 16, b: 26, l: 44 }, iw = W - pad.l - pad.r, ih = H - pad.t - pad.b, N = 52;
  const r = rng(4242); const out: number[] = []; let v = 42000;
  for (let i = 0; i < N; i++) { v += (r() - 0.5) * 6000 + Math.sin(i / 8) * 2500; out.push(Math.max(20000, v)); }
  const avg = out.reduce((a, b) => a + b, 0) / N;
  let lo = Math.min(...out), hi = Math.max(...out); const padY = (hi - lo) * 0.2; lo -= padY; hi += padY;
  const X = (i: number) => pad.l + (iw * i) / (N - 1);
  const Y = (val: number) => pad.t + ih * (1 - (val - lo) / (hi - lo));
  const els: React.ReactNode[] = [];
  for (let g = 0; g <= 4; g++) {
    const y = pad.t + (ih * g) / 4;
    els.push(<line key={`gl${g}`} x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke={AXIS} strokeWidth={1} />);
    els.push(<text key={`gt${g}`} x={pad.l - 6} y={y + 3} textAnchor="end" fontSize={9.5} fill={TICK} fontFamily={F}>{Math.round((hi - ((hi - lo) * g) / 4) / 1000)}k</text>);
  }
  const pts = out.map((val, i) => [X(i), Y(val)] as [number, number]);
  const by = Y(avg);
  els.push(<path key="area" d={`M ${X(0)} ${by} L ${pts.map((p) => p.join(" ")).join(" L ")} L ${X(N - 1)} ${by} Z`} fill="#06b281" fillOpacity={0.07} />);
  els.push(<line key="base" x1={pad.l} x2={W - pad.r} y1={by} y2={by} stroke="#9a9da2" strokeWidth={1.4} strokeDasharray="5 4" />);
  els.push(<text key="baset" x={W - pad.r} y={by - 5} textAnchor="end" fontSize={10} fill="#9a9da2" fontFamily={F}>역사적 평균</text>);
  els.push(<path key="ln" d={`M ${pts.map((p) => p.join(" ")).join(" L ")}`} fill="none" stroke="#06b281" strokeWidth={2.2} strokeLinejoin="round" />);
  const last = pts[pts.length - 1];
  els.push(<circle key="dot" cx={last[0]} cy={last[1]} r={4} fill="#06b281" stroke="#fff" strokeWidth={2} />);
  for (let k = 0; k <= 3; k++) { const i = Math.round(((N - 1) * k) / 3); els.push(<text key={`xt${k}`} x={X(i)} y={H - 8} textAnchor="middle" fontSize={9.5} fill={TICK} fontFamily={F}>{2023 + k}</text>); }
  return <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", marginTop: 6 }}>{els}</svg>;
}

/* ─────────────── 단지 비교 시세추이 ─────────────── */
export function CompareChart({ indexed }: { indexed: boolean }) {
  const W = 1080, H = 230, pad = { t: 16, r: 16, b: 26, l: 44 }, iw = W - pad.l - pad.r, ih = H - pad.t - pad.b, N = 36;
  const cols: [string, number][] = [["#06b281", 24.0], ["#2f6fe0", 18.5], ["#8d63e9", 13.2]];
  const seriesArr = cols.map((c, ci) => { const r = rng(700 + ci * 90); const out: number[] = []; let v = c[1]; for (let i = 0; i < N; i++) { v += v * ((r() - 0.42) * 0.02); out.push(v); } return out; });
  const disp = seriesArr.map((s) => (indexed ? s.map((v) => (v / s[0]) * 100) : s));
  let lo = Infinity, hi = -Infinity; disp.forEach((s) => s.forEach((v) => { if (v < lo) lo = v; if (v > hi) hi = v; }));
  const padY = (hi - lo) * 0.15 || 1; lo -= padY; hi += padY;
  const X = (i: number) => pad.l + (iw * i) / (N - 1);
  const Y = (v: number) => pad.t + ih * (1 - (v - lo) / (hi - lo));
  const els: React.ReactNode[] = [];
  for (let g = 0; g <= 4; g++) {
    const y = pad.t + (ih * g) / 4;
    els.push(<line key={`gl${g}`} x1={pad.l} x2={W - pad.r} y1={y} y2={y} stroke={AXIS} strokeWidth={1} />);
    els.push(<text key={`gt${g}`} x={pad.l - 6} y={y + 3} textAnchor="end" fontSize={9.5} fill={TICK} fontFamily={F}>{(hi - ((hi - lo) * g) / 4).toFixed(0)}{indexed ? "" : "억"}</text>);
  }
  for (let k = 0; k <= 3; k++) { const i = Math.round(((N - 1) * k) / 3); els.push(<text key={`xt${k}`} x={X(i)} y={H - 8} textAnchor="middle" fontSize={9.5} fill={TICK} fontFamily={F}>{2023 + k}</text>); }
  disp.forEach((s, ci) => {
    const pts = s.map((v, i) => [X(i), Y(v)] as [number, number]);
    els.push(<path key={`ln${ci}`} d={`M ${pts.map((p) => p.join(" ")).join(" L ")}`} fill="none" stroke={cols[ci][0]} strokeWidth={2} strokeLinejoin="round" />);
    const last = pts[pts.length - 1];
    els.push(<circle key={`dot${ci}`} cx={last[0]} cy={last[1]} r={3.5} fill={cols[ci][0]} stroke="#fff" strokeWidth={2} />);
  });
  return <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", marginTop: 6 }}>{els}</svg>;
}
