"use client";

/**
 * 내집마련 리포트 CTA — 퍼플 그라데이션 (기획서 §2-11)
 * variant "1a" 인라인 슬림 스트립 / "1c" 풀블리드 어텐션 밴드
 * ⚠️ 카피는 표시광고법 심의 대비 교체 가능하게 분리 (headA/headB/highlight)
 */

const REPORT_URL = "https://dev-app.boospatch.com/services/report";

export default function CTABanner({ variant = "1a" }: { variant?: "1a" | "1c" }) {
  if (variant === "1c") {
    return (
      <div
        style={{
          position: "relative", overflow: "hidden", borderRadius: 20,
          background: "radial-gradient(120% 140% at 50% 0%,#faf7ff 0%,#efe7fd 45%,#e6d9fb 100%)",
          border: "1px solid #e0d4fb", padding: "44px 32px", margin: "40px 0 0",
        }}
      >
        <div
          style={{
            position: "absolute", inset: 0,
            backgroundImage:
              "linear-gradient(rgba(128,80,255,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(128,80,255,.07) 1px,transparent 1px)",
            backgroundSize: "38px 38px",
            transform: "perspective(520px) rotateX(46deg)", transformOrigin: "center bottom",
            maskImage: "linear-gradient(to top,#000,transparent 78%)",
            WebkitMaskImage: "linear-gradient(to top,#000,transparent 78%)",
          }}
        />
        <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 16 }}>
          <span
            style={{
              display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, fontWeight: 800,
              color: "#7c3aed", background: "#fff", border: "1px solid #e3d9fb", padding: "6px 13px",
              borderRadius: 999, boxShadow: "0 4px 12px rgba(122,81,214,.12)",
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8024ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <path d="M14 2v6h6" />
            </svg>
            부스패치 내집마련 리포트
          </span>
          <div style={{ fontSize: 32, fontWeight: 800, color: "#1a1e23", letterSpacing: "-.03em", lineHeight: 1.24 }}>
            단돈 <span style={{ color: "#7c3aed" }}>3만원</span>으로<br />
            <span style={{ color: "#7c3aed" }}>1억 더</span> 오르는 단지를 찾아드립니다
          </div>
          <div style={{ fontSize: 15, color: "#5a4a78", maxWidth: 520, lineHeight: 1.5 }}>
            내 자산과 소득을 입력하면, 지금 매수 가능한 지역·단지를 1:1 맞춤 분석해 드려요.
          </div>
          <a
            href={REPORT_URL}
            style={{
              marginTop: 6, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 10,
              background: "linear-gradient(180deg,#9c7bef 0%,#7a51d6 100%)", color: "#fff", fontWeight: 800,
              fontSize: 17, padding: "17px 38px", borderRadius: 999, boxShadow: "0 14px 30px rgba(122,81,214,.38)",
            }}
          >
            1:1 맞춤 내집마련 리포트 바로가기<span style={{ fontSize: 19 }}>→</span>
          </a>
        </div>
      </div>
    );
  }

  // variant 1a
  return (
    <div
      style={{
        position: "relative", overflow: "hidden", borderRadius: 16,
        background: "linear-gradient(120deg,#f3eefe 0%,#efe9fc 55%,#f6f1ff 100%)",
        border: "1px solid #e3d9fb", margin: "28px 0",
      }}
    >
      <div
        style={{
          position: "absolute", inset: 0,
          backgroundImage:
            "linear-gradient(rgba(128,80,255,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(128,80,255,.06) 1px,transparent 1px)",
          backgroundSize: "30px 30px",
        }}
      />
      <div style={{ position: "absolute", top: -60, right: 60, width: 280, height: 280, borderRadius: 999, background: "radial-gradient(circle,rgba(128,80,255,.16),transparent 70%)" }} />
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap", padding: "22px 28px" }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <div style={{ fontSize: 19, fontWeight: 800, color: "#1a1e23", letterSpacing: "-.02em", lineHeight: 1.35 }}>
            커피 한 잔 값 <span style={{ color: "#7c3aed" }}>3만원</span>으로, <span style={{ color: "#7c3aed" }}>1억 더</span> 오르는 단지 찾기
          </div>
          <div style={{ fontSize: 13, color: "#63666c", marginTop: 3 }}>내 자산·소득 기반 1:1 맞춤 내집마련 리포트</div>
        </div>
        <a
          href={REPORT_URL}
          style={{
            flexShrink: 0, whiteSpace: "nowrap", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 9,
            background: "linear-gradient(180deg,#9c7bef 0%,#7a51d6 100%)", color: "#fff", fontWeight: 800, fontSize: 15.5,
            padding: "14px 26px", borderRadius: 999, boxShadow: "0 10px 22px rgba(122,81,214,.34)",
          }}
        >
          리포트 바로가기<span style={{ fontSize: 17 }}>→</span>
        </a>
      </div>
    </div>
  );
}
