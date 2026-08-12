"use client";

import { useEffect, useState } from "react";
import type { MockUserData } from "../_lib/mockData";

const STAGES = {
  headline: 0,
  data1: 500,
  data2: 700,
  data3: 900,
  data4: 1100,
  analyzing: 1500,
  searching: 1800,
  dbIcons: 2000,
  doneButton: 3000,
} as const;

function DataDot() {
  return (
    <span
      style={{
        width: 8,
        height: 8,
        borderRadius: "50%",
        background: "var(--bp-primary)",
        display: "inline-block",
        flexShrink: 0,
        boxShadow: "0 0 0 0 rgba(6,178,129,0.6)",
        animation: "bpBlink 1.4s ease-in-out infinite",
      }}
    />
  );
}

function DBIcon({
  label,
  delay,
  fromX,
  fromY,
}: {
  label: string;
  delay: number;
  fromX: number;
  fromY: number;
}) {
  return (
    <div
      style={{
        position: "absolute",
        left: "50%",
        top: "50%",
        transform: "translate(-50%, -50%)",
        opacity: 0,
        animation: `bpConverge 1.8s ${delay}ms cubic-bezier(0.22, 1, 0.36, 1) forwards`,
        // CSS custom props for keyframes
        ["--from-x" as string]: `${fromX}px`,
        ["--from-y" as string]: `${fromY}px`,
      }}
    >
      <div
        style={{
          background: "#fff",
          border: "1px solid var(--bp-gray-200)",
          borderRadius: 10,
          padding: "8px 14px",
          fontSize: 12,
          fontWeight: 600,
          color: "var(--bp-gray-700, #2a2e35)",
          boxShadow: "0 6px 18px rgba(0,0,0,0.08)",
          whiteSpace: "nowrap",
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: "var(--bp-primary)",
          }}
        />
        {label}
      </div>
    </div>
  );
}

export default function ScreenA({
  user,
  onNext,
}: {
  user: MockUserData;
  onNext: () => void;
}) {
  const [t, setT] = useState(0);

  useEffect(() => {
    const timers = Object.values(STAGES).map((ms) =>
      window.setTimeout(() => setT((prev) => Math.max(prev, ms)), ms)
    );
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, []);

  const visible = (stage: keyof typeof STAGES) => t >= STAGES[stage];

  return (
    <div
      style={{
        minHeight: 540,
        padding: "48px 32px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        background: "#fff",
      }}
    >
      <style>{`
        @keyframes bpBlink {
          0%, 100% { opacity: 1; }
          50%      { opacity: 0.35; }
        }
        @keyframes bpFadeUp {
          0%   { opacity: 0; transform: translateY(8px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @keyframes bpConverge {
          0% {
            opacity: 0;
            transform: translate(calc(-50% + var(--from-x)), calc(-50% + var(--from-y))) scale(0.8);
          }
          25% {
            opacity: 1;
            transform: translate(calc(-50% + var(--from-x)), calc(-50% + var(--from-y))) scale(1);
          }
          90% {
            opacity: 1;
            transform: translate(-50%, -50%) scale(0.85);
          }
          100% {
            opacity: 0;
            transform: translate(-50%, -50%) scale(0.6);
          }
        }
      `}</style>

      {/* 헤드라인 */}
      <div
        style={{
          fontSize: 38,
          fontWeight: 800,
          color: "var(--bp-gray-900)",
          letterSpacing: "-0.02em",
          opacity: visible("headline") ? 1 : 0,
          transform: visible("headline") ? "translateY(0)" : "translateY(8px)",
          transition: "all 500ms cubic-bezier(0.22, 1, 0.36, 1)",
          textAlign: "center",
          marginBottom: 40,
          position: "relative",
          zIndex: 5,
        }}
      >
        <span style={{ color: "var(--bp-primary)" }}>{user.name}</span>
        <span>님을 위한</span>
      </div>

      {/* 회원 데이터 4줄 */}
      <ul
        style={{
          listStyle: "none",
          padding: 0,
          margin: 0,
          display: "flex",
          flexDirection: "column",
          gap: 12,
          marginBottom: 40,
          position: "relative",
          zIndex: 5,
        }}
      >
        {[
          { stage: "data1" as const, text: `연봉 ${user.income.toLocaleString()}만원` },
          { stage: "data2" as const, text: `현금 ${(user.cash / 10000).toFixed(1)}억원` },
          { stage: "data3" as const, text: `직장 ${user.workplace}` },
          { stage: "data4" as const, text: `통근 ${user.commuteMin}분 이내` },
        ].map((row) => (
          <li
            key={row.stage}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              fontSize: 18,
              color: "var(--bp-gray-900)",
              fontWeight: 500,
              opacity: visible(row.stage) ? 1 : 0,
              transform: visible(row.stage) ? "translateY(0)" : "translateY(6px)",
              transition: "all 400ms ease",
            }}
          >
            <DataDot />
            {row.text}
          </li>
        ))}
      </ul>

      {/* 분석 메시지 + DB 아이콘 컨테이너 */}
      <div
        style={{
          position: "relative",
          width: "100%",
          maxWidth: 560,
          height: 160,
          marginTop: 8,
        }}
      >
        {/* DB 아이콘들 (회원명 쪽 = 컨테이너 중앙으로 모임) */}
        {visible("dbIcons") && (
          <>
            <DBIcon label="부스패치 단지DB 50만+" delay={0} fromX={-220} fromY={-30} />
            <DBIcon label="국토부 실거래" delay={150} fromX={220} fromY={-30} />
            <DBIcon label="네이버맵 통근" delay={300} fromX={0} fromY={60} />
          </>
        )}

        {/* 분석 메시지 (DB 아이콘 위에 표시) */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            zIndex: 2,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              fontSize: 16,
              fontWeight: 700,
              color: "var(--bp-gray-900)",
              opacity: visible("analyzing") ? 1 : 0,
              transform: visible("analyzing") ? "translateY(0)" : "translateY(6px)",
              transition: "all 400ms ease",
            }}
          >
            <span
              style={{
                width: 14,
                height: 14,
                borderRadius: "50%",
                border: "2px solid var(--bp-primary)",
                borderTopColor: "transparent",
                animation: "spin 0.8s linear infinite",
              }}
            />
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            AI가 분석을 시작합니다
          </div>

          <div
            style={{
              fontSize: 13,
              color: "var(--bp-gray-500)",
              opacity: visible("searching") ? 1 : 0,
              transition: "opacity 400ms ease",
            }}
          >
            조건에 맞는 단지를 찾는 중
          </div>
        </div>
      </div>

      {/* 데모용 다음 버튼 (실서비스에서는 3초 후 자동 전환) */}
      <div
        style={{
          marginTop: 48,
          opacity: visible("doneButton") ? 1 : 0,
          transform: visible("doneButton") ? "translateY(0)" : "translateY(8px)",
          transition: "all 400ms ease",
          textAlign: "center",
        }}
      >
        <button
          onClick={onNext}
          disabled={!visible("doneButton")}
          style={{
            padding: "14px 32px",
            background: "linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)",
            color: "#fff",
            border: "none",
            borderRadius: 10,
            fontSize: 15,
            fontWeight: 700,
            cursor: visible("doneButton") ? "pointer" : "default",
            boxShadow: "0 8px 22px rgba(99, 102, 241, 0.35)",
            letterSpacing: "-0.01em",
          }}
        >
          분석 결과 미리보기 →
        </button>
        <div style={{ fontSize: 11, color: "var(--bp-gray-400)", marginTop: 10 }}>
          데모 모드 · 실서비스에서는 3초 후 자동 전환됩니다
        </div>
      </div>
    </div>
  );
}
