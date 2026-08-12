"use client";

import { useEffect, useState } from "react";
import { MOCK_TOP10, type MockUserData } from "../_lib/mockData";

function fmtMan(v: number) {
  if (v >= 10000) {
    const eok = Math.floor(v / 10000);
    const rem = v % 10000;
    return rem === 0 ? `${eok}억원` : `${eok}억 ${rem.toLocaleString()}만원`;
  }
  return `${v.toLocaleString()}만원`;
}

function MaskedName({ length, intensity = "normal" }: { length: number; intensity?: "normal" | "strong" }) {
  // 글자 수만큼 ▓ 표시. 4-5자마다 띄어쓰기
  const chunks: number[] = [];
  let remaining = length;
  while (remaining > 0) {
    const take = Math.min(remaining, remaining > 5 ? 3 : remaining);
    chunks.push(take);
    remaining -= take;
  }
  return (
    <span
      style={{
        fontFamily: "monospace",
        letterSpacing: "0.05em",
        color: intensity === "strong" ? "var(--bp-gray-400)" : "var(--bp-gray-600)",
        filter: intensity === "strong" ? "blur(0.5px)" : "none",
      }}
    >
      {chunks.map((n, i) => (
        <span key={i}>
          {"▓".repeat(n)}
          {i < chunks.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}

function useCountUp(target: number, durationMs = 800) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setN(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);
  return n;
}

function RankBadge({ rank }: { rank: number }) {
  const isTop3 = rank <= 3;
  const colors = isTop3
    ? { bg: "var(--bp-primary)", color: "#fff" }
    : { bg: "var(--bp-gray-100)", color: "var(--bp-gray-600)" };
  return (
    <div
      style={{
        width: 30,
        height: 30,
        borderRadius: 8,
        background: colors.bg,
        color: colors.color,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 13,
        fontWeight: 800,
        flexShrink: 0,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {isTop3 && (
        <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" style={{ marginRight: 2 }}>
          <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8 5.8 21.3l2.4-7.4L2 9.4h7.6L12 2z" />
        </svg>
      )}
      {rank}
    </div>
  );
}

function LockIcon({ size = 14, strong = false }: { size?: number; strong?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={strong ? "var(--bp-gray-600)" : "var(--bp-gray-400)"}
      strokeWidth={strong ? 2.5 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

export default function ScreenD({
  user,
  onPay,
}: {
  user: MockUserData;
  onPay: (product: "basic" | "expert") => void;
}) {
  const d = MOCK_TOP10;
  const matchedCount = useCountUp(d.totalMatchedCount, 900);
  const [shaking, setShaking] = useState<number | null>(null);

  const triggerShake = (rank: number) => {
    setShaking(rank);
    window.setTimeout(() => setShaking(null), 500);
  };

  return (
    <div style={{ padding: "32px 32px 80px" }}>
      <style>{`
        @keyframes bpShake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-4px); }
          40% { transform: translateX(4px); }
          60% { transform: translateX(-3px); }
          80% { transform: translateX(2px); }
        }
      `}</style>

      {/* 타이틀 */}
      <header style={{ marginBottom: 28 }}>
        <h1
          style={{
            fontSize: 30,
            fontWeight: 800,
            color: "var(--bp-gray-900)",
            letterSpacing: "-0.02em",
            margin: 0,
            marginBottom: 10,
            lineHeight: 1.25,
          }}
        >
          <span style={{ color: "var(--bp-primary)" }}>{user.name}</span>
          <span>님께 매칭된 </span>
          <span>Top10</span>
        </h1>
        <div style={{ fontSize: 13, color: "var(--bp-gray-600)", marginBottom: 14 }}>
          최대 매수금액 <strong style={{ color: "var(--bp-gray-900)" }}>{fmtMan(d.maxPurchasePrice)}</strong> · 통근 {user.commuteMin}분 이내
        </div>
        <div
          style={{
            display: "inline-flex",
            alignItems: "baseline",
            gap: 6,
            padding: "10px 16px",
            background: "var(--bp-primary-100)",
            borderRadius: 10,
          }}
        >
          <span style={{ fontSize: 13, color: "var(--bp-primary-500)", fontWeight: 600 }}>
            회원님 조건에 맞는
          </span>
          <span
            style={{
              fontSize: 24,
              fontWeight: 800,
              color: "var(--bp-primary-500)",
              fontVariantNumeric: "tabular-nums",
              letterSpacing: "-0.02em",
            }}
          >
            {matchedCount}
          </span>
          <span style={{ fontSize: 13, color: "var(--bp-primary-500)", fontWeight: 600 }}>
            개 단지 발견
          </span>
        </div>
      </header>

      {/* Top10 리스트 */}
      <section style={{ marginBottom: 28 }}>
        <div
          style={{
            background: "#fff",
            border: "1px solid var(--bp-gray-200)",
            borderRadius: 12,
            overflow: "hidden",
          }}
        >
          {d.top10.map((item, i) => {
            const isStrongLock = item.rank >= 6;
            return (
              <div
                key={item.rank}
                onClick={() => triggerShake(item.rank)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  padding: "14px 18px",
                  borderBottom: i < d.top10.length - 1 ? "1px solid var(--bp-gray-100)" : "none",
                  cursor: "pointer",
                  background: isStrongLock ? "var(--bp-gray-50)" : "#fff",
                  animation: shaking === item.rank ? "bpShake 0.5s ease-in-out" : "none",
                  transition: "background 150ms ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "var(--bp-primary-100)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = isStrongLock ? "var(--bp-gray-50)" : "#fff";
                }}
              >
                <RankBadge rank={item.rank} />
                <div style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 700 }}>
                  <MaskedName length={item.nameLength} intensity={isStrongLock ? "strong" : "normal"} />
                </div>
                <div
                  style={{
                    fontSize: 13,
                    color: "var(--bp-gray-700, #2a2e35)",
                    fontWeight: 700,
                    fontVariantNumeric: "tabular-nums",
                    minWidth: 70,
                    textAlign: "right",
                  }}
                >
                  {item.priceRange}
                </div>
                <div
                  style={{
                    fontSize: 13,
                    color: "var(--bp-gray-500)",
                    fontVariantNumeric: "tabular-nums",
                    minWidth: 50,
                    textAlign: "right",
                  }}
                >
                  {item.commute}분
                </div>
                <LockIcon size={isStrongLock ? 18 : 14} strong={isStrongLock} />
              </div>
            );
          })}
        </div>
        <div style={{ fontSize: 11, color: "var(--bp-gray-400)", marginTop: 8, textAlign: "center" }}>
          단지명 클릭 시 흔들림 — 데모용 인터랙션
        </div>
      </section>

      {/* 권역 매칭 */}
      <section style={{ marginBottom: 28 }}>
        <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--bp-gray-900)", margin: 0, marginBottom: 12 }}>
          수도권 5개 권역에서 매칭됨
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8 }}>
          {d.regions.map((r) => (
            <div
              key={r.code}
              style={{
                padding: "14px 12px",
                background: "#fff",
                border: "1px solid var(--bp-gray-200)",
                borderRadius: 10,
                textAlign: "center",
              }}
            >
              <div style={{ fontSize: 11, color: "var(--bp-gray-500)", fontWeight: 600, marginBottom: 4 }}>
                권역 {r.code}
              </div>
              <div style={{ fontSize: 18, fontWeight: 800, color: "var(--bp-gray-900)", fontVariantNumeric: "tabular-nums" }}>
                {r.count}
              </div>
              <div style={{ fontSize: 11, color: "var(--bp-gray-500)" }}>개 단지</div>
            </div>
          ))}
        </div>
      </section>

      {/* 신뢰 강화 */}
      <section style={{ marginBottom: 28 }}>
        <div
          style={{
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 12,
          }}
        >
          <div
            style={{
              flex: "1 1 240px",
              padding: "14px 18px",
              background: "var(--bp-gray-50)",
              borderRadius: 10,
              fontSize: 13,
              color: "var(--bp-gray-700, #2a2e35)",
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--bp-primary)" }} />
            이번 주 <strong style={{ color: "var(--bp-gray-900)" }}>{d.weeklyPurchaseCount}명</strong>이 레포트를 받았어요
          </div>
        </div>
        <div
          style={{
            padding: "18px 20px",
            background: "#fff",
            border: "1px solid var(--bp-gray-200)",
            borderRadius: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: "50%",
                background: "var(--bp-primary-100)",
                color: "var(--bp-primary-500)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 13,
                fontWeight: 800,
              }}
            >
              김
            </div>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--bp-gray-900)" }}>
                {d.testimonial.author}
              </div>
              <div style={{ fontSize: 11, color: "var(--bp-gray-500)" }}>{d.testimonial.summary}</div>
            </div>
          </div>
          <div style={{ fontSize: 14, color: "var(--bp-gray-900)", fontWeight: 600, fontStyle: "italic" }}>
            “{d.testimonial.content}”
          </div>
        </div>
      </section>

      {/* CTA 영역 */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 10,
          marginBottom: 12,
          alignItems: "center",
        }}
      >
        <button
          onClick={() => onPay("basic")}
          style={{
            width: "100%",
            maxWidth: 480,
            padding: "18px 32px",
            background: "linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)",
            color: "#fff",
            border: "none",
            borderRadius: 12,
            fontSize: 17,
            fontWeight: 800,
            cursor: "pointer",
            boxShadow: "0 12px 30px rgba(99, 102, 241, 0.4)",
            letterSpacing: "-0.01em",
            transition: "transform 150ms ease",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = "translateY(-1px)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = "translateY(0)";
          }}
        >
          결제하고 전체 받기 — 30,000원
        </button>
        <div style={{ fontSize: 11, color: "var(--bp-gray-500)" }}>10분 내 즉시 열람</div>

        <button
          onClick={() => onPay("expert")}
          style={{
            width: "100%",
            maxWidth: 480,
            padding: "14px 24px",
            background: "#fff",
            color: "var(--bp-gray-900)",
            border: "1.5px solid var(--bp-gray-300)",
            borderRadius: 12,
            fontSize: 14,
            fontWeight: 700,
            cursor: "pointer",
            letterSpacing: "-0.01em",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            marginTop: 6,
            transition: "all 150ms ease",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = "var(--bp-primary)";
            e.currentTarget.style.background = "var(--bp-primary-100)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = "var(--bp-gray-300)";
            e.currentTarget.style.background = "#fff";
          }}
        >
          <span>💎</span>
          <span>7만원 전문가 검토로 받기</span>
        </button>
        <div style={{ fontSize: 11, color: "var(--bp-gray-400)", textAlign: "center" }}>
          차액 4만원 / 48시간 내 차감 가능 · 더 깊이 있는 상담은 결제 후 선택할 수 있어요
        </div>
      </div>
    </div>
  );
}
