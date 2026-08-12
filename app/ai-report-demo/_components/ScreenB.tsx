"use client";

import { REPORT_SECTIONS, type MockUserData } from "../_lib/mockData";

function BlurredPreview({ sectionNo }: { sectionNo: number }) {
  // 섹션별로 다른 블러 더미 시각: 차트형 / 리스트형 / 카드형
  const variant = sectionNo % 3;
  return (
    <div
      style={{
        position: "relative",
        width: 110,
        height: 64,
        borderRadius: 8,
        overflow: "hidden",
        background: "var(--bp-gray-50)",
        border: "1px solid var(--bp-gray-100)",
        flexShrink: 0,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          padding: 8,
          display: "flex",
          flexDirection: "column",
          gap: 4,
          filter: "blur(5px)",
          opacity: 0.85,
        }}
      >
        {variant === 0 && (
          <>
            <div style={{ height: 6, background: "var(--bp-primary-200, #ade2d5)", borderRadius: 2, width: "70%" }} />
            <div style={{ height: 6, background: "var(--bp-gray-300)", borderRadius: 2, width: "90%" }} />
            <div style={{ height: 6, background: "var(--bp-gray-300)", borderRadius: 2, width: "55%" }} />
            <div style={{ height: 6, background: "var(--bp-primary-200, #ade2d5)", borderRadius: 2, width: "80%" }} />
          </>
        )}
        {variant === 1 && (
          <div style={{ display: "flex", gap: 4, alignItems: "flex-end", height: "100%" }}>
            {[60, 80, 45, 90, 70, 55, 85].map((h, i) => (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: `${h}%`,
                  background: i === 3 ? "var(--bp-primary)" : "var(--bp-gray-300)",
                  borderRadius: 2,
                }}
              />
            ))}
          </div>
        )}
        {variant === 2 && (
          <>
            <div style={{ display: "flex", gap: 4 }}>
              <div style={{ width: 22, height: 22, background: "var(--bp-primary-200, #ade2d5)", borderRadius: 4 }} />
              <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 3, justifyContent: "center" }}>
                <div style={{ height: 5, background: "var(--bp-gray-300)", borderRadius: 2, width: "85%" }} />
                <div style={{ height: 5, background: "var(--bp-gray-300)", borderRadius: 2, width: "60%" }} />
              </div>
            </div>
            <div style={{ height: 5, background: "var(--bp-gray-300)", borderRadius: 2, width: "100%", marginTop: 4 }} />
            <div style={{ height: 5, background: "var(--bp-gray-300)", borderRadius: 2, width: "75%" }} />
          </>
        )}
      </div>

      {/* 자물쇠 오버레이 */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(255,255,255,0.35)",
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--bp-gray-500)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="11" width="18" height="11" rx="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      </div>
    </div>
  );
}

export default function ScreenB({
  user,
  onNext,
}: {
  user: MockUserData;
  onNext: () => void;
}) {
  return (
    <div style={{ padding: "32px 32px 80px" }}>
      {/* 타이틀 영역 */}
      <header style={{ marginBottom: 36 }}>
        <h1
          style={{
            fontSize: 32,
            fontWeight: 800,
            color: "var(--bp-gray-900)",
            letterSpacing: "-0.02em",
            margin: 0,
            marginBottom: 10,
            lineHeight: 1.25,
          }}
        >
          <span style={{ color: "var(--bp-primary)" }}>{user.name}</span>
          <span>님 정밀 분석</span>
        </h1>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span
            style={{
              fontSize: 13,
              fontWeight: 600,
              padding: "4px 10px",
              background: "var(--bp-primary-100)",
              color: "var(--bp-primary-500)",
              borderRadius: 999,
            }}
          >
            32페이지 · 6개 섹션
          </span>
          <span style={{ fontSize: 13, color: "var(--bp-gray-500)" }}>
            회원님 조건에 맞춘 1:1 분석 결과
          </span>
        </div>
      </header>

      {/* 6개 섹션 카드 */}
      <ul
        style={{
          listStyle: "none",
          padding: 0,
          margin: 0,
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        {REPORT_SECTIONS.map((section) => (
          <li
            key={section.no}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 18,
              padding: "20px 22px",
              background: "#fff",
              border: "1px solid var(--bp-gray-200)",
              borderRadius: 14,
              transition: "all 200ms ease",
              cursor: "default",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = "var(--bp-primary-200, #ade2d5)";
              e.currentTarget.style.boxShadow = "0 6px 18px rgba(0,0,0,0.04)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "var(--bp-gray-200)";
              e.currentTarget.style.boxShadow = "none";
            }}
          >
            {/* 좌측 큰 숫자 */}
            <div
              style={{
                fontSize: 36,
                fontWeight: 800,
                color: "var(--bp-primary)",
                fontVariantNumeric: "tabular-nums",
                width: 48,
                textAlign: "center",
                lineHeight: 1,
                flexShrink: 0,
              }}
            >
              {section.no}
            </div>

            {/* 중앙 텍스트 */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 17,
                  fontWeight: 700,
                  color: "var(--bp-gray-900)",
                  marginBottom: 4,
                  letterSpacing: "-0.01em",
                }}
              >
                {section.title}
              </div>
              <div style={{ fontSize: 14, color: "var(--bp-gray-600)", lineHeight: 1.5 }}>
                {section.desc}
              </div>
              {section.badge && (
                <div
                  style={{
                    marginTop: 8,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 12,
                    fontWeight: 600,
                    color: section.badgeAccent ? "var(--bp-primary-500)" : "var(--bp-gray-500)",
                    background: section.badgeAccent ? "var(--bp-primary-100)" : "var(--bp-gray-50)",
                    padding: "4px 10px",
                    borderRadius: 6,
                  }}
                >
                  {section.badge}
                </div>
              )}
            </div>

            {/* 우측 블러 미리보기 */}
            <BlurredPreview sectionNo={section.no} />
          </li>
        ))}
      </ul>

      {/* 데이터 출처 */}
      <div
        style={{
          marginTop: 28,
          padding: "16px 20px",
          background: "var(--bp-gray-50)",
          borderRadius: 10,
          fontSize: 12,
          color: "var(--bp-gray-500)",
          lineHeight: 1.7,
        }}
      >
        <div style={{ fontWeight: 600, color: "var(--bp-gray-600)", marginBottom: 4 }}>
          데이터 출처
        </div>
        <div>부스패치 단지DB 50만+ · 국토부 실거래 + 네이버맵 통근 매트릭스 · 최신 10.15 대출 규제 자동 반영</div>
      </div>

      {/* CTA */}
      <div style={{ marginTop: 36, textAlign: "center" }}>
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
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            transition: "transform 150ms ease",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = "translateY(-1px)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = "translateY(0)";
          }}
        >
          다음: 회원님 자금플랜 보기 →
        </button>
        <div style={{ fontSize: 11, color: "var(--bp-gray-400)", marginTop: 12 }}>
          데모 모드 · 화면 C는 아직 구현 전입니다
        </div>
      </div>
    </div>
  );
}
