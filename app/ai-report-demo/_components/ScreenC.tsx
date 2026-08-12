"use client";

import { MOCK_FUNDING, FUNDING_LOCKED_ITEMS, type MockUserData } from "../_lib/mockData";

function fmtMan(v: number) {
  if (v >= 10000) return `${(v / 10000).toFixed(1).replace(/\.0$/, "")}억 ${(v % 10000).toLocaleString()}만원`.replace(" 0만원", "");
  return `${v.toLocaleString()}만원`;
}

function QuintileBar({ quintile }: { quintile: string }) {
  // 5단계: 하 / 중하 / 중 / 중상 / 상
  const idx = ["하위", "중하위", "중간", "중상위", "상위"].indexOf(quintile);
  return (
    <div style={{ display: "flex", gap: 4, marginTop: 10 }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <div
          key={i}
          style={{
            flex: 1,
            height: 6,
            borderRadius: 3,
            background: i === idx ? "var(--bp-primary)" : "var(--bp-gray-200)",
          }}
        />
      ))}
    </div>
  );
}

function GaugeBar({ value, max = 40, accent = false }: { value: number; max?: number; accent?: boolean }) {
  const pct = Math.min(100, (value / max) * 100);
  return (
    <div style={{ marginTop: 10 }}>
      <div
        style={{
          position: "relative",
          height: 8,
          background: "var(--bp-gray-100)",
          borderRadius: 4,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: `${pct}%`,
            background: accent ? "var(--bp-primary)" : "var(--bp-gray-500)",
            borderRadius: 4,
          }}
        />
      </div>
      <div style={{ fontSize: 11, color: "var(--bp-gray-500)", marginTop: 4 }}>
        {accent ? "DSR 40% 한도 기준" : `${max}% 기준`}
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  unit,
  hint,
  children,
}: {
  label: string;
  value: string;
  unit?: string;
  hint?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        padding: "20px 22px",
        background: "#fff",
        border: "1px solid var(--bp-gray-200)",
        borderRadius: 12,
      }}
    >
      <div style={{ fontSize: 13, color: "var(--bp-gray-500)", fontWeight: 600 }}>{label}</div>
      <div style={{ marginTop: 8, display: "flex", alignItems: "baseline", gap: 4 }}>
        <span style={{ fontSize: 28, fontWeight: 800, color: "var(--bp-gray-900)", letterSpacing: "-0.02em" }}>
          {value}
        </span>
        {unit && <span style={{ fontSize: 14, color: "var(--bp-gray-600)", fontWeight: 600 }}>{unit}</span>}
      </div>
      {hint && (
        <div style={{ fontSize: 12, color: "var(--bp-primary-500)", marginTop: 4, fontWeight: 600 }}>{hint}</div>
      )}
      {children}
    </div>
  );
}

function LockedItem({ title, desc }: { title: string; desc: string }) {
  return (
    <div
      onClick={() => {
        // 데모: 살짝 흔들리고 토스트 alert
        const el = document.activeElement as HTMLElement | null;
        el?.blur?.();
      }}
      style={{
        position: "relative",
        padding: "16px 18px",
        background: "var(--bp-gray-50)",
        border: "1px dashed var(--bp-gray-300)",
        borderRadius: 10,
        display: "flex",
        alignItems: "center",
        gap: 14,
        cursor: "pointer",
        transition: "all 150ms ease",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = "var(--bp-primary-100)";
        e.currentTarget.style.borderColor = "var(--bp-primary-200, #ade2d5)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = "var(--bp-gray-50)";
        e.currentTarget.style.borderColor = "var(--bp-gray-300)";
      }}
    >
      <div
        style={{
          width: 32,
          height: 32,
          borderRadius: 8,
          background: "#fff",
          border: "1px solid var(--bp-gray-200)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--bp-gray-500)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: "var(--bp-gray-900)", marginBottom: 2 }}>
          {title}
        </div>
        <div style={{ fontSize: 12, color: "var(--bp-gray-500)" }}>{desc}</div>
      </div>
      <div
        style={{
          padding: "4px 10px",
          borderRadius: 6,
          background: "var(--bp-gray-200)",
          fontSize: 11,
          color: "var(--bp-gray-600)",
          fontWeight: 600,
          flexShrink: 0,
        }}
      >
        결제 후 공개
      </div>
    </div>
  );
}

export default function ScreenC({
  user,
  onNext,
}: {
  user: MockUserData;
  onNext: () => void;
}) {
  const f = MOCK_FUNDING;

  return (
    <div style={{ padding: "32px 32px 80px" }}>
      {/* 타이틀 */}
      <header style={{ marginBottom: 32 }}>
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
          <span>님 자금플랜</span>
        </h1>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              padding: "4px 10px",
              background: "var(--bp-primary-100)",
              color: "var(--bp-primary-500)",
              borderRadius: 999,
            }}
          >
            10.15 대출 규제 반영
          </span>
          <span style={{ fontSize: 12, color: "var(--bp-gray-500)" }}>
            분석 기준일: 2026.04.30
          </span>
        </div>
      </header>

      {/* 재무 진단 3카드 */}
      <section style={{ marginBottom: 28 }}>
        <h2
          style={{
            fontSize: 13,
            fontWeight: 700,
            color: "var(--bp-gray-500)",
            margin: 0,
            marginBottom: 12,
            letterSpacing: "0.05em",
          }}
        >
          재무 진단
        </h2>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <MetricCard label="연소득 분위" value={`${f.income.toLocaleString()}`} unit="만원" hint={`(${f.incomeQuintile})`}>
            <QuintileBar quintile={f.incomeQuintile} />
          </MetricCard>
          <MetricCard label="현재 DSR" value={f.currentDSR.toFixed(1)} unit="%">
            <GaugeBar value={f.currentDSR} max={40} accent />
          </MetricCard>
          <MetricCard
            label="추가대출 여력"
            value={`${f.additionalDSRCapacity.toFixed(1)}`}
            unit="%p"
            hint="DSR 40% 기준"
          >
            <GaugeBar value={f.additionalDSRCapacity} max={40} accent />
          </MetricCard>
        </div>
      </section>

      {/* 대출 가능액 */}
      <section style={{ marginBottom: 28 }}>
        <h2
          style={{
            fontSize: 13,
            fontWeight: 700,
            color: "var(--bp-gray-500)",
            margin: 0,
            marginBottom: 12,
            letterSpacing: "0.05em",
          }}
        >
          대출 가능액 (10.15 대책 적용)
        </h2>
        <div
          style={{
            background: "#fff",
            border: "1px solid var(--bp-gray-200)",
            borderRadius: 12,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "16px 22px",
              borderBottom: "1px solid var(--bp-gray-100)",
            }}
          >
            <div style={{ flex: 1, fontSize: 14, color: "var(--bp-gray-600)" }}>DSR 한도</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "var(--bp-gray-900)", fontVariantNumeric: "tabular-nums" }}>
              {fmtMan(f.dsrLimit)}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "16px 22px",
              borderBottom: "1px solid var(--bp-gray-100)",
            }}
          >
            <div style={{ flex: 1, fontSize: 14, color: "var(--bp-gray-600)" }}>
              LTV 한도{" "}
              <span style={{ fontSize: 12, color: "var(--bp-primary-500)", fontWeight: 600, marginLeft: 4 }}>
                (생애최초 {f.ltvRate}%)
              </span>
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "var(--bp-gray-900)", fontVariantNumeric: "tabular-nums" }}>
              {fmtMan(f.ltvLimit)}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "20px 22px",
              background: "var(--bp-primary-100)",
            }}
          >
            <div
              style={{
                flex: 1,
                fontSize: 15,
                fontWeight: 700,
                color: "var(--bp-primary-500)",
              }}
            >
              최종 가능액
            </div>
            <div
              style={{
                fontSize: 30,
                fontWeight: 800,
                color: "var(--bp-primary-500)",
                fontVariantNumeric: "tabular-nums",
                letterSpacing: "-0.02em",
              }}
            >
              {fmtMan(f.finalLoanLimit)}
            </div>
          </div>
        </div>
      </section>

      {/* 잠금 영역 */}
      <section style={{ marginBottom: 28 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            marginBottom: 12,
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--bp-gray-600)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <h2
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: "var(--bp-gray-900)",
              margin: 0,
            }}
          >
            결제 후 전체 공개
          </h2>
          <span style={{ fontSize: 12, color: "var(--bp-gray-500)" }}>
            회원님 데이터 기반으로 이미 계산되었어요
          </span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {FUNDING_LOCKED_ITEMS.map((item, i) => (
            <LockedItem key={i} {...item} />
          ))}
        </div>
      </section>

      {/* 신뢰 강화 */}
      <div
        style={{
          padding: "14px 18px",
          background: "var(--bp-gray-50)",
          borderRadius: 10,
          fontSize: 12,
          color: "var(--bp-gray-500)",
          lineHeight: 1.7,
          marginBottom: 32,
        }}
      >
        이 자금플랜은 회원님 답변을 토대로 AI가 즉시 산출한 결과입니다 · 10.15 대책 + 스트레스 DSR 3.0% 자동 반영
      </div>

      {/* CTA */}
      <div style={{ textAlign: "center" }}>
        <button
          onClick={onNext}
          style={{
            padding: "16px 40px",
            background: "linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)",
            color: "#fff",
            border: "none",
            borderRadius: 12,
            fontSize: 16,
            fontWeight: 700,
            cursor: "pointer",
            boxShadow: "0 10px 28px rgba(99, 102, 241, 0.35)",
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
          다음: 매칭된 Top10 보기 →
        </button>
      </div>
    </div>
  );
}
