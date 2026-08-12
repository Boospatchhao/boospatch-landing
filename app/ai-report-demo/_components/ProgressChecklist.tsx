"use client";

export type ScreenKey = "A" | "B" | "C" | "D" | "E";

type SubStep = { key: "1/3" | "2/3" | "3/3"; label: string };

const SUB_STEPS: SubStep[] = [
  { key: "1/3", label: "받게 될 구성" },
  { key: "2/3", label: "자금플랜" },
  { key: "3/3", label: "Top10" },
];

const STEPS: { idx: number; label: string }[] = [
  { idx: 1, label: "내 정보 입력" },
  { idx: 2, label: "기존 보유 대출" },
  { idx: 3, label: "매수 가능 금액 확인" },
  { idx: 4, label: "중요 우선순위" },
  { idx: 5, label: "선호 부동산" },
  { idx: 6, label: "AI 분석 결과 미리보기" },
  { idx: 7, label: "결제" },
];

function CheckIcon({ color = "var(--bp-primary)" }: { color?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function PulseDot() {
  return (
    <span
      style={{
        width: 10,
        height: 10,
        borderRadius: "50%",
        background: "var(--bp-primary)",
        display: "inline-block",
        boxShadow: "0 0 0 0 rgba(6,178,129,0.6)",
        animation: "bpPulse 1.6s ease-out infinite",
      }}
    />
  );
}

export default function ProgressChecklist({ screen }: { screen: ScreenKey }) {
  // 현재 화면 → 진행 중 단계 매핑
  // A,B,C,D = 6번 진행중 (각각 sub 단계가 다름), E = 7번 진행중
  const activeMain = screen === "E" ? 7 : 6;
  const activeSub: SubStep["key"] | null =
    screen === "B" ? "1/3" : screen === "C" ? "2/3" : screen === "D" ? "3/3" : screen === "A" ? "1/3" : null;

  return (
    <aside
      style={{
        position: "sticky",
        top: "calc(var(--header-height) + 56px)",
        alignSelf: "flex-start",
        width: "100%",
        background: "#fff",
        border: "1px solid var(--bp-gray-200)",
        borderRadius: 12,
        padding: "20px 18px",
      }}
    >
      <style>{`
        @keyframes bpPulse {
          0%   { box-shadow: 0 0 0 0   rgba(6,178,129,0.55); }
          70%  { box-shadow: 0 0 0 10px rgba(6,178,129,0); }
          100% { box-shadow: 0 0 0 0   rgba(6,178,129,0); }
        }
      `}</style>

      <div
        style={{
          fontSize: 12,
          color: "var(--bp-gray-500)",
          marginBottom: 14,
          letterSpacing: "0.02em",
          fontWeight: 600,
        }}
      >
        진행 단계
      </div>

      <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 12 }}>
        {STEPS.map((step) => {
          const completed = step.idx < activeMain;
          const active = step.idx === activeMain;
          const upcoming = step.idx > activeMain;

          return (
            <li key={step.idx} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {/* 좌측 인디케이터 */}
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: "50%",
                    background: completed
                      ? "var(--bp-primary-100)"
                      : active
                      ? "#fff"
                      : "var(--bp-gray-100)",
                    border: active ? "2px solid var(--bp-primary)" : "none",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {completed ? (
                    <CheckIcon />
                  ) : active ? (
                    <PulseDot />
                  ) : (
                    <span style={{ fontSize: 11, color: "var(--bp-gray-400)", fontWeight: 600 }}>{step.idx}</span>
                  )}
                </span>

                <span
                  style={{
                    fontSize: 14,
                    color: completed
                      ? "var(--bp-gray-600)"
                      : active
                      ? "var(--bp-gray-900)"
                      : "var(--bp-gray-400)",
                    fontWeight: active ? 700 : completed ? 500 : 500,
                    lineHeight: 1.4,
                  }}
                >
                  {step.label}
                </span>
              </div>

              {/* 6번 진행 중일 때 sub 단계 펼침 */}
              {step.idx === 6 && active && (
                <ul
                  style={{
                    listStyle: "none",
                    padding: 0,
                    margin: 0,
                    marginLeft: 32,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  {SUB_STEPS.map((sub) => {
                    const subDone =
                      activeSub === "2/3"
                        ? sub.key === "1/3"
                        : activeSub === "3/3"
                        ? sub.key === "1/3" || sub.key === "2/3"
                        : false;
                    const subActive = sub.key === activeSub;

                    return (
                      <li
                        key={sub.key}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          fontSize: 13,
                          color: subActive
                            ? "var(--bp-gray-900)"
                            : subDone
                            ? "var(--bp-gray-600)"
                            : "var(--bp-gray-400)",
                          fontWeight: subActive ? 700 : 500,
                        }}
                      >
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: "50%",
                            background: subDone
                              ? "var(--bp-primary)"
                              : subActive
                              ? "var(--bp-primary)"
                              : "var(--bp-gray-300)",
                            display: "inline-block",
                          }}
                        />
                        <span style={{ minWidth: 28, fontVariantNumeric: "tabular-nums", color: "var(--bp-gray-500)", fontSize: 11 }}>
                          {sub.key}
                        </span>
                        <span>{sub.label}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}
