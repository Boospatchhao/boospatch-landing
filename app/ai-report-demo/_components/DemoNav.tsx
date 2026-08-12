"use client";

import type { ScreenKey } from "./ProgressChecklist";

const SCREENS: { key: ScreenKey; label: string; sub: string; ready: boolean }[] = [
  { key: "A", label: "A", sub: "분석 시작 애니메이션", ready: true },
  { key: "B", label: "B", sub: "받게 될 구성 (6섹션)", ready: true },
  { key: "C", label: "C", sub: "자금플랜", ready: true },
  { key: "D", label: "D", sub: "Top10 마스킹", ready: true },
  { key: "E", label: "E", sub: "결제 (5단 가격)", ready: true },
];

export default function DemoNav({
  current,
  onSelect,
}: {
  current: ScreenKey;
  onSelect: (k: ScreenKey) => void;
}) {
  return (
    <div
      style={{
        position: "sticky",
        top: "var(--header-height)",
        zIndex: 40,
        background: "linear-gradient(180deg, #1a1e23 0%, #2a2e35 100%)",
        color: "#fff",
        borderBottom: "1px solid #000",
        padding: "10px 24px",
      }}
    >
      <div
        style={{
          maxWidth: 1280,
          margin: "0 auto",
          display: "flex",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: "0.1em",
              padding: "3px 8px",
              borderRadius: 4,
              background: "linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)",
              color: "#fff",
            }}
          >
            DEMO
          </span>
          <span style={{ fontSize: 13, color: "#cbd5e1", fontWeight: 600 }}>
            AI 리포트 사용자 여정
          </span>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {SCREENS.map((s) => {
            const active = s.key === current;
            return (
              <button
                key={s.key}
                onClick={() => s.ready && onSelect(s.key)}
                disabled={!s.ready}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: active ? "1px solid #06b281" : "1px solid #4b5563",
                  background: active ? "rgba(6,178,129,0.15)" : "transparent",
                  color: active ? "#fff" : s.ready ? "#cbd5e1" : "#6b7280",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: s.ready ? "pointer" : "not-allowed",
                  transition: "all 150ms ease",
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: active ? "#06b281" : s.ready ? "#cbd5e1" : "#6b7280",
                  }}
                >
                  화면 {s.label}
                </span>
                <span style={{ fontSize: 11, opacity: 0.7 }}>{s.sub}</span>
                {!s.ready && (
                  <span
                    style={{
                      fontSize: 9,
                      padding: "2px 5px",
                      borderRadius: 3,
                      background: "#4b5563",
                      color: "#9ca3af",
                      fontWeight: 700,
                    }}
                  >
                    WIP
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div style={{ marginLeft: "auto", fontSize: 11, color: "#94a3b8" }}>
          데모 모드 · 자동 전환 OFF · Mock 데이터
        </div>
      </div>
    </div>
  );
}
