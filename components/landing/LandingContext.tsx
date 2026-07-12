"use client";

import { createContext, useContext, useCallback, useMemo, useState } from "react";
import type { MetricKey } from "@/lib/landing/data";
import { SIDO, SIGUNGU_NAMES, GAP_DATA, sigunguOf, kwonOf, sidoKey } from "@/lib/landing/data";

export type TabKey =
  | "market" | "leading" | "grade" | "gap" | "volume" | "daily" | "subscription" | "compare";
export type RegionFeat = "gap" | "volume" | "daily" | "compare";
export interface RegSel { s: string; g: string; }

export interface LandingState {
  tab: TabKey;
  sub: MetricKey;
  path: string[];               // [] 전국 / [시도] / [시도,시군구]
  source: "kb" | "reb";
  listType: "sale" | "jeonse" | "wolse";
  leadSido: string;
  leadSigungu: string;
  leadOpen: number | null;
  gradeScope: string[];         // [] / [권역] / [권역,시도] / [권역,시도,시군구]
  gradeTier: number;
  gapPair: string;
  regionOpen: RegionFeat | "grade" | null;
  reg: Record<RegionFeat, RegSel>;
  volPeriod: "w" | "m" | "q";
  surgeLevel: "sido" | "sigungu" | "complex";
  shareOpen: boolean;
  dailySub: "high" | "region" | "rebound";
  dailyTrade: "sale" | "jeonse";
  subProject: number;
  cmpTab: "basic" | "trend" | "detail";
  cmpIndex: boolean;
}

export const INITIAL_STATE: LandingState = {
  tab: "market",
  sub: "price",
  path: [],
  source: "kb",
  listType: "sale",
  leadSido: "서울",
  leadSigungu: "강남구",
  leadOpen: null,
  gradeScope: [],
  gradeTier: 1,
  gapPair: "59_84",
  regionOpen: null,
  reg: { gap: { s: "전체", g: "전체" }, volume: { s: "전체", g: "전체" }, daily: { s: "전체", g: "전체" }, compare: { s: "전체", g: "전체" } },
  volPeriod: "w",
  surgeLevel: "complex",
  shareOpen: false,
  dailySub: "high",
  dailyTrade: "sale",
  subProject: 0,
  cmpTab: "basic",
  cmpIndex: false,
};

type Patch = Partial<LandingState> | ((s: LandingState) => Partial<LandingState>);

interface Ctx {
  state: LandingState;
  set: (patch: Patch) => void;
  selectTab: (k: TabKey) => void;
  selectSub: (k: MetricKey) => void;
  setReg: (feat: RegionFeat, patch: Partial<RegSel>) => void;
  drill: (name: string) => void;
  crumbTo: (i: number) => void;
}

const LandingCtx = createContext<Ctx | null>(null);

export function LandingProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<LandingState>(INITIAL_STATE);

  const set = useCallback((patch: Patch) => {
    setState((s) => ({ ...s, ...(typeof patch === "function" ? patch(s) : patch) }));
  }, []);

  const selectTab = useCallback((k: TabKey) => setState((s) => ({ ...s, tab: k, path: [] })), []);
  const selectSub = useCallback((k: MetricKey) => setState((s) => ({ ...s, sub: k })), []);
  const setReg = useCallback(
    (feat: RegionFeat, patch: Partial<RegSel>) =>
      setState((s) => ({ ...s, reg: { ...s.reg, [feat]: { ...s.reg[feat], ...patch } } })),
    []
  );
  const drill = useCallback(
    (name: string) =>
      setState((s) => {
        if (s.path.length === 0) return { ...s, path: [name] };
        if (s.path.length === 1) return { ...s, path: [s.path[0], name] };
        return s;
      }),
    []
  );
  const crumbTo = useCallback((i: number) => setState((s) => ({ ...s, path: s.path.slice(0, i) })), []);

  const value = useMemo<Ctx>(
    () => ({ state, set, selectTab, selectSub, setReg, drill, crumbTo }),
    [state, set, selectTab, selectSub, setReg, drill, crumbTo]
  );
  return <LandingCtx.Provider value={value}>{children}</LandingCtx.Provider>;
}

export function useLanding(): Ctx {
  const c = useContext(LandingCtx);
  if (!c) throw new Error("useLanding must be used within LandingProvider");
  return c;
}

/* ── 지역 필터 헬퍼 (state 기반 순수 계산) ── */
export function sgListFor(state: LandingState, feat: RegionFeat): string[] {
  const s = state.reg[feat].s;
  if (s === "전체") return [];
  if (feat === "gap") {
    return [...new Set(GAP_DATA[state.gapPair].filter((r) => r.sido === s).map((r) => r.sg))];
  }
  const k = SIDO.find((x) => x.name === s);
  return k ? SIGUNGU_NAMES[k.key] || [] : [];
}
export function regLabel(state: LandingState, feat: RegionFeat | "grade"): string {
  if (feat === "grade") {
    const sc = state.gradeScope;
    return sc.length < 2 ? "전국" : sc.slice(1).join(" ");
  }
  const c = state.reg[feat];
  return c.s === "전체" ? "전국" : c.s + (c.g !== "전체" ? " " + c.g : "");
}

/* re-export 자주 쓰는 것 */
export { SIDO, SIGUNGU_NAMES, sigunguOf, kwonOf, sidoKey };
