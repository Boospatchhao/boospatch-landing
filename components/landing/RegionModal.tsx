"use client";

/** 지역 필터 모달 — gap/volume/daily/compare/grade 공용 (기획서 §1.2 지역 필터) */
import { useLanding, sgListFor, regLabel, type RegionFeat } from "./LandingContext";
import { sigunguOf, kwonOf, SIDO } from "@/lib/landing/data";

const REG_SIDO_LIST = ["전체", "서울", "경기", "인천", "부산", "대구"];

const rgRow = (on: boolean): React.CSSProperties => ({
  display: "flex", alignItems: "center", gap: 9, width: "100%", padding: "8px 12px", border: "none",
  background: on ? "#f0f2f6" : "transparent", borderRadius: 6, textAlign: "left", cursor: "pointer", fontFamily: "inherit",
});
const rgBox = (on: boolean): React.CSSProperties => ({
  width: 18, height: 18, borderRadius: 5, border: `1.5px solid ${on ? "#06b281" : "#cfd3d8"}`,
  background: on ? "#06b281" : "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center",
  flexShrink: 0, transition: "all .12s",
});
const rgLabel = (on: boolean): React.CSSProperties => ({
  fontSize: 13.5, fontWeight: on ? 700 : 500, color: on ? "#1a1e23" : "#494d52",
  whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
});

interface Item { label: string; on: boolean; onSelect: () => void; }
function Row({ it }: { it: Item }) {
  return (
    <button onClick={it.onSelect} style={rgRow(it.on)}>
      <span style={rgBox(it.on)}>{it.on && <span style={{ color: "#fff", fontSize: 11, fontWeight: 900, lineHeight: 1 }}>✓</span>}</span>
      <span style={rgLabel(it.on)}>{it.label}</span>
    </button>
  );
}
function Col({ title, items, last }: { title: string; items: Item[]; last?: boolean }) {
  return (
    <div style={{ padding: "10px 8px", borderRight: last ? "none" : "1px solid #f0f2f6" }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#9a9da2", padding: "6px 12px 8px" }}>{title}</div>
      <div style={{ maxHeight: 340, overflowY: "auto" }}>
        {items.map((it, i) => <Row key={i} it={it} />)}
      </div>
    </div>
  );
}

export default function RegionModal() {
  const { state, set, setReg } = useLanding();
  const feat = state.regionOpen;
  if (!feat) return null;

  let cols: { title: string; items: Item[]; last?: boolean }[] = [];
  let labelSel = "전국";
  let sub = "";

  if (feat === "grade") {
    const sc = state.gradeScope;
    const curS = sc[1] || "전체", curG = sc[2] || "전체";
    const sgL = ["전체", ...(curS !== "전체" ? sigunguOf(curS) : [])];
    cols = [
      {
        title: "시/도",
        items: REG_SIDO_LIST.map((x) => ({
          label: x, on: curS === x,
          onSelect: x === "전체"
            ? () => set({ gradeScope: [], gradeTier: 1 })
            : () => { const k = kwonOf(x); set({ gradeScope: [k ? k.name : "수도권", x], gradeTier: 1 }); },
        })),
      },
      {
        title: "시/군/구", last: true,
        items: sgL.map((x) => ({
          label: x, on: curG === x,
          onSelect: curS === "전체" ? () => {} : x === "전체"
            ? () => { const k = kwonOf(curS); set({ gradeScope: [k ? k.name : "수도권", curS], gradeTier: 1 }); }
            : () => { const k = kwonOf(curS); set({ gradeScope: [k ? k.name : "수도권", curS, x], gradeTier: 1 }); },
        })),
      },
    ];
    labelSel = regLabel(state, "grade");
    sub = "선택한 지역의 급지 분포가 표시됩니다.";
  } else {
    const f = feat as RegionFeat;
    const cur = state.reg[f];
    const sgL = ["전체", ...sgListFor(state, f)];
    cols = [
      {
        title: "시/도",
        items: REG_SIDO_LIST.map((x) => ({ label: x, on: cur.s === x, onSelect: () => setReg(f, { s: x, g: "전체" }) })),
      },
      {
        title: "시/군/구", last: true,
        items: sgL.map((x) => ({ label: x, on: cur.g === x, onSelect: cur.s === "전체" ? () => {} : () => setReg(f, { g: x }) })),
      },
    ];
    labelSel = regLabel(state, f);
    sub = { gap: "선택한 지역의 단지가 검색됩니다.", volume: "선택한 지역의 거래량이 표시됩니다.", daily: "선택한 지역의 실거래가 표시됩니다.", compare: "선택한 지역 내 단지를 비교합니다." }[f];
  }

  const close = () => set({ regionOpen: null });
  const reset = () => {
    if (feat === "grade") set({ gradeScope: [], gradeTier: 1 });
    else setReg(feat as RegionFeat, { s: "전체", g: "전체" });
  };

  return (
    <div onClick={close} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(26,30,35,.4)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: 720, maxWidth: "100%", maxHeight: "86vh", background: "#fff", borderRadius: 16, boxShadow: "0 24px 48px rgba(26,30,35,.16)", display: "flex", flexDirection: "column", overflow: "hidden" }}
      >
        <div style={{ display: "flex", alignItems: "center", padding: "20px 24px", borderBottom: "1px solid #f0f2f6" }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>지역 필터</div>
          <span style={{ flex: 1 }} />
          <button onClick={close} style={{ width: 32, height: 32, border: "none", background: "none", borderRadius: 8, fontSize: 15, color: "#63666c", cursor: "pointer" }}>✕</button>
        </div>
        <div style={{ padding: "16px 24px 4px", fontSize: 13, color: "#7e8186" }}>{sub}</div>
        <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: "10px 24px 16px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", border: "1px solid #f0f2f6", borderRadius: 10, overflow: "hidden" }}>
            {cols.map((c, i) => <Col key={i} {...c} />)}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", padding: "14px 24px", borderTop: "1px solid #f0f2f6", background: "#f8f9fc" }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: "#18997d" }}>{labelSel}</span>
          <span style={{ flex: 1 }} />
          <button onClick={reset} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "none", border: "none", color: "#494d52", fontSize: 13, fontWeight: 600, marginRight: 14, cursor: "pointer", whiteSpace: "nowrap" }}>↻ 초기화</button>
          <button onClick={close} style={{ background: "#06b281", border: "none", color: "#fff", borderRadius: 999, padding: "9px 22px", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>적용</button>
        </div>
      </div>
    </div>
  );
}

/** 지역 필터 열기 버튼 (핀 아이콘 + 라벨 + 캐럿) */
export function RegionButton({ feat }: { feat: RegionFeat | "grade" }) {
  const { state, set } = useLanding();
  return (
    <button
      onClick={() => set({ regionOpen: feat })}
      style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "#fff", border: "1px solid #e4e6ea", borderRadius: 8, padding: "8px 13px", fontSize: 13, fontWeight: 700, color: "#1a1e23", cursor: "pointer", whiteSpace: "nowrap" }}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#18997d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z" /><circle cx="12" cy="10" r="3" />
      </svg>
      {regLabel(state, feat)}
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#9a9da2" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
    </button>
  );
}
