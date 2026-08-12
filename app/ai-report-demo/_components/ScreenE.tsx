"use client";

import { useMemo, useState } from "react";
import {
  MOCK_PRODUCTS,
  MOCK_TOP10,
  MOCK_FUNDING,
  REFUND_POLICY,
  type PricingProduct,
} from "../_lib/mockData";

type ProductCode = PricingProduct["code"];
type PaymentMethod = "kakaopay" | "naverpay" | "card";

const PAY_METHODS: { code: PaymentMethod; label: string }[] = [
  { code: "kakaopay", label: "카카오페이" },
  { code: "naverpay", label: "네이버페이" },
  { code: "card", label: "신용/체크카드" },
];

function CheckIcon({ color = "var(--bp-primary)" }: { color?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function PriceCard({
  product,
  selected,
  onSelect,
}: {
  product: PricingProduct;
  selected: boolean;
  onSelect: () => void;
}) {
  const isRecommended = !!product.recommended;
  const scale = isRecommended ? 1.0 : 1.0; // 데스크탑 단일 컬럼이라 사이즈 강조는 패딩으로 대체

  return (
    <button
      onClick={onSelect}
      style={{
        width: "100%",
        textAlign: "left",
        padding: isRecommended ? "20px 22px" : "18px 22px",
        background: selected ? "var(--bp-primary-100)" : "#fff",
        border: selected
          ? "2px solid var(--bp-primary)"
          : isRecommended
          ? "2px solid var(--bp-primary-200, #ade2d5)"
          : "1px solid var(--bp-gray-200)",
        borderRadius: 12,
        cursor: "pointer",
        position: "relative",
        transition: "all 150ms ease",
        boxShadow: selected ? "0 6px 18px rgba(6,178,129,0.12)" : "none",
        transform: `scale(${scale})`,
        transformOrigin: "left center",
      }}
      onMouseEnter={(e) => {
        if (!selected) {
          e.currentTarget.style.borderColor = "var(--bp-primary)";
        }
      }}
      onMouseLeave={(e) => {
        if (!selected) {
          e.currentTarget.style.borderColor = isRecommended
            ? "var(--bp-primary-200, #ade2d5)"
            : "var(--bp-gray-200)";
        }
      }}
    >
      {/* 상단 배지 */}
      {(product.recommended || product.popular || product.premium) && (
        <div
          style={{
            position: "absolute",
            top: -10,
            left: 18,
            padding: "4px 10px",
            borderRadius: 6,
            fontSize: 11,
            fontWeight: 800,
            letterSpacing: "0.05em",
            color: "#fff",
            background: product.recommended
              ? "var(--bp-primary)"
              : product.premium
              ? "linear-gradient(135deg, #8b5cf6, #6366f1)"
              : "var(--bp-gray-600)",
          }}
        >
          {product.recommended ? "추천" : product.premium ? "프리미엄" : "가장 많이 선택"}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        {/* 라디오 */}
        <div
          style={{
            width: 22,
            height: 22,
            borderRadius: "50%",
            border: selected ? "6px solid var(--bp-primary)" : "2px solid var(--bp-gray-300)",
            background: selected ? "#fff" : "transparent",
            flexShrink: 0,
            transition: "all 150ms ease",
          }}
        />

        {/* 본문 */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
            <span
              style={{
                fontSize: 22,
                fontWeight: 800,
                color: "var(--bp-gray-900)",
                fontVariantNumeric: "tabular-nums",
                letterSpacing: "-0.02em",
              }}
            >
              {product.price.toLocaleString()}원
            </span>
            <span style={{ fontSize: 14, fontWeight: 700, color: "var(--bp-gray-700, #2a2e35)" }}>
              {product.name}
            </span>
          </div>
          <div style={{ fontSize: 12, color: "var(--bp-gray-500)", marginTop: 4 }}>
            {product.oneliner}
          </div>
        </div>

        {/* 잔여 건수 */}
        {product.remainingLabel && product.remainingCount !== undefined && (
          <div
            style={{
              padding: "4px 10px",
              borderRadius: 6,
              background: product.remainingCount <= 3 ? "var(--bp-red-50)" : "var(--bp-gray-50)",
              color: product.remainingCount <= 3 ? "var(--bp-red-500)" : "var(--bp-gray-600)",
              fontSize: 11,
              fontWeight: 700,
              flexShrink: 0,
              textAlign: "center",
              lineHeight: 1.3,
            }}
          >
            {product.remainingLabel}
            <br />
            {product.remainingCount}건
          </div>
        )}
      </div>
    </button>
  );
}

function RefundTable() {
  const toneColor = (tone: "good" | "warn" | "bad") =>
    tone === "good" ? "var(--bp-primary-500)" : tone === "warn" ? "#d97706" : "var(--bp-gray-500)";
  const toneBg = (tone: "good" | "warn" | "bad") =>
    tone === "good" ? "var(--bp-primary-100)" : tone === "warn" ? "#fef3c7" : "var(--bp-gray-100)";

  return (
    <div
      style={{
        background: "#fff",
        border: "1px solid var(--bp-gray-200)",
        borderRadius: 12,
        overflow: "hidden",
      }}
    >
      {REFUND_POLICY.map((row, i) => (
        <div
          key={i}
          style={{
            display: "flex",
            alignItems: "center",
            padding: "12px 18px",
            borderBottom: i < REFUND_POLICY.length - 1 ? "1px solid var(--bp-gray-100)" : "none",
          }}
        >
          <div style={{ flex: 1, fontSize: 13, color: "var(--bp-gray-700, #2a2e35)" }}>{row.state}</div>
          <div
            style={{
              padding: "3px 10px",
              borderRadius: 6,
              background: toneBg(row.tone),
              color: toneColor(row.tone),
              fontSize: 13,
              fontWeight: 800,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {row.rate}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ScreenE({
  initialProduct = "expert",
  onBack,
}: {
  initialProduct?: ProductCode;
  onBack: () => void;
}) {
  const [selected, setSelected] = useState<ProductCode>(initialProduct);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("kakaopay");
  const [agree, setAgree] = useState({ refund: false, info: false, privacy: true });
  const [marketing, setMarketing] = useState(false);

  const product = useMemo(() => MOCK_PRODUCTS.find((p) => p.code === selected)!, [selected]);
  const allAgreed = agree.refund && agree.info && agree.privacy;

  const handlePay = () => {
    if (!allAgreed) {
      alert("필수 동의 항목을 모두 체크해주세요.");
      return;
    }
    alert(`[데모] ${product.name} ${product.price.toLocaleString()}원 결제 진행 (${payMethod})\n\n실서비스에서는 포트원 결제 모달이 호출됩니다.`);
  };

  return (
    <div style={{ padding: "32px 32px 120px" }}>
      {/* 헤더 + 미리본 결과 요약 */}
      <header style={{ marginBottom: 28 }}>
        <h1
          style={{
            fontSize: 28,
            fontWeight: 800,
            color: "var(--bp-gray-900)",
            letterSpacing: "-0.02em",
            margin: 0,
            marginBottom: 12,
          }}
        >
          거의 다 왔어요
        </h1>
        <div
          style={{
            padding: "18px 20px",
            background: "var(--bp-primary-100)",
            border: "1px solid var(--bp-primary-200, #ade2d5)",
            borderRadius: 12,
          }}
        >
          <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 11, color: "var(--bp-primary-500)", fontWeight: 700, marginBottom: 4 }}>
                매수 가능 단지
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, color: "var(--bp-gray-900)", fontVariantNumeric: "tabular-nums" }}>
                {MOCK_TOP10.totalMatchedCount}개
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--bp-primary-500)", fontWeight: 700, marginBottom: 4 }}>
                매칭 권역
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, color: "var(--bp-gray-900)", fontVariantNumeric: "tabular-nums" }}>
                {MOCK_TOP10.regions.length}개
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--bp-primary-500)", fontWeight: 700, marginBottom: 4 }}>
                최종 대출 가능액
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, color: "var(--bp-gray-900)", fontVariantNumeric: "tabular-nums" }}>
                3억 1,500만원
              </div>
            </div>
          </div>
          <div style={{ fontSize: 12, color: "var(--bp-gray-600)" }}>
            결제 후 단지명·권역·상세 분석 모두 공개
          </div>
        </div>
      </header>

      {/* 가격 라더 */}
      <section style={{ marginBottom: 28 }}>
        <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--bp-gray-900)", margin: 0, marginBottom: 14 }}>
          원하시는 분석 깊이를 선택하세요
        </h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {MOCK_PRODUCTS.map((p) => (
            <PriceCard
              key={p.code}
              product={p}
              selected={selected === p.code}
              onSelect={() => setSelected(p.code)}
            />
          ))}
        </div>
      </section>

      {/* 선택된 옵션 상세 */}
      <section style={{ marginBottom: 28 }}>
        <div
          style={{
            background: "#fff",
            border: "1px solid var(--bp-gray-200)",
            borderRadius: 12,
            padding: "20px 22px",
          }}
        >
          <div style={{ fontSize: 12, color: "var(--bp-gray-500)", fontWeight: 700, marginBottom: 8 }}>
            선택된 옵션
          </div>
          <div style={{ fontSize: 16, fontWeight: 800, color: "var(--bp-gray-900)", marginBottom: 14 }}>
            {product.name}
          </div>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {product.includes.map((line, i) => (
              <li key={i} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: "var(--bp-gray-700, #2a2e35)" }}>
                <CheckIcon />
                {line}
              </li>
            ))}
          </ul>
          <div
            style={{
              marginTop: 14,
              padding: "10px 12px",
              background: "var(--bp-gray-50)",
              borderRadius: 8,
              fontSize: 12,
              color: "var(--bp-gray-600)",
            }}
          >
            <strong style={{ color: "var(--bp-gray-900)" }}>SLA</strong> · {product.sla}
          </div>

          {/* 사회적 증거 */}
          <div style={{ marginTop: 12, fontSize: 12, color: "var(--bp-gray-500)", display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--bp-primary)" }} />
            {product.social}
          </div>
        </div>
      </section>

      {/* 환불 정책 */}
      <section style={{ marginBottom: 28 }}>
        <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--bp-gray-900)", margin: 0, marginBottom: 12 }}>
          안심하고 결제하세요
        </h2>
        <RefundTable />
        <div style={{ fontSize: 11, color: "var(--bp-gray-500)", marginTop: 8 }}>
          결제 후에도 언제든 마이페이지에서 환불 신청 가능해요
        </div>
      </section>

      {/* 결제 수단 */}
      <section style={{ marginBottom: 28 }}>
        <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--bp-gray-900)", margin: 0, marginBottom: 12 }}>
          결제 수단
        </h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {PAY_METHODS.map((m) => (
            <button
              key={m.code}
              onClick={() => setPayMethod(m.code)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "12px 18px",
                background: payMethod === m.code ? "var(--bp-primary-100)" : "#fff",
                border: payMethod === m.code ? "2px solid var(--bp-primary)" : "1px solid var(--bp-gray-200)",
                borderRadius: 10,
                cursor: "pointer",
                width: "100%",
                textAlign: "left",
                fontSize: 14,
                fontWeight: 600,
                color: "var(--bp-gray-900)",
                transition: "all 150ms ease",
              }}
            >
              <div
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: "50%",
                  border: payMethod === m.code ? "5px solid var(--bp-primary)" : "2px solid var(--bp-gray-300)",
                  background: "#fff",
                  flexShrink: 0,
                }}
              />
              {m.label}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 11, color: "var(--bp-gray-400)", marginTop: 8 }}>
          포트원 결제 시스템 사용 · 카드 정보는 부스패치에 저장되지 않아요
        </div>
      </section>

      {/* 동의 */}
      <section style={{ marginBottom: 24 }}>
        <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--bp-gray-900)", margin: 0, marginBottom: 12 }}>
          약관 동의
        </h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {[
            { key: "refund" as const, label: "결제 진행 및 환불 정책에 동의합니다", required: true, checked: agree.refund },
            { key: "info" as const, label: "본 레포트는 정보 제공 목적이며 부동산 중개·투자 자문이 아님을 이해합니다", required: true, checked: agree.info },
            { key: "privacy" as const, label: "개인정보 수집·이용에 동의합니다 (가입 시 동의 완료)", required: true, checked: agree.privacy },
          ].map((row) => (
            <label
              key={row.key}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                cursor: "pointer",
                padding: "8px 0",
              }}
            >
              <input
                type="checkbox"
                checked={row.checked}
                onChange={(e) => setAgree((prev) => ({ ...prev, [row.key]: e.target.checked }))}
                style={{ width: 18, height: 18, marginTop: 2, accentColor: "var(--bp-primary)", cursor: "pointer" }}
              />
              <span style={{ fontSize: 13, color: "var(--bp-gray-700, #2a2e35)", lineHeight: 1.5 }}>
                <span style={{ color: "var(--bp-red-500)", fontWeight: 700, marginRight: 4 }}>[필수]</span>
                {row.label}
              </span>
            </label>
          ))}
          <label
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              cursor: "pointer",
              padding: "8px 0",
              borderTop: "1px solid var(--bp-gray-100)",
              marginTop: 4,
              paddingTop: 12,
            }}
          >
            <input
              type="checkbox"
              checked={marketing}
              onChange={(e) => setMarketing(e.target.checked)}
              style={{ width: 18, height: 18, marginTop: 2, accentColor: "var(--bp-primary)", cursor: "pointer" }}
            />
            <span style={{ fontSize: 13, color: "var(--bp-gray-500)", lineHeight: 1.5 }}>
              <span style={{ color: "var(--bp-gray-500)", fontWeight: 700, marginRight: 4 }}>[선택]</span>
              마케팅 알림 수신 동의 (카카오·이메일·SMS)
            </span>
          </label>
        </div>
      </section>

      {/* 결제 버튼 (sticky 하단) */}
      <div
        style={{
          position: "sticky",
          bottom: 16,
          marginTop: 24,
          padding: "16px 20px",
          background: "#fff",
          border: "1px solid var(--bp-gray-200)",
          borderRadius: 14,
          boxShadow: "0 -4px 20px rgba(0,0,0,0.08)",
          display: "flex",
          alignItems: "center",
          gap: 16,
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 11, color: "var(--bp-gray-500)", fontWeight: 600, marginBottom: 2 }}>
            선택한 상품
          </div>
          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--bp-gray-900)" }}>
            {product.name} · <span style={{ fontVariantNumeric: "tabular-nums" }}>{product.price.toLocaleString()}원</span>
          </div>
        </div>
        <button
          onClick={handlePay}
          disabled={!allAgreed}
          style={{
            padding: "16px 32px",
            background: allAgreed
              ? "linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)"
              : "var(--bp-gray-300)",
            color: "#fff",
            border: "none",
            borderRadius: 10,
            fontSize: 15,
            fontWeight: 800,
            cursor: allAgreed ? "pointer" : "not-allowed",
            boxShadow: allAgreed ? "0 8px 22px rgba(99, 102, 241, 0.35)" : "none",
            letterSpacing: "-0.01em",
            whiteSpace: "nowrap",
            transition: "all 150ms ease",
          }}
          title={!allAgreed ? "결제 정보를 확인해주세요" : ""}
        >
          {allAgreed ? `${product.price.toLocaleString()}원 결제하기` : "결제 정보를 확인해주세요"}
        </button>
      </div>

      {/* 뒤로가기 */}
      <div style={{ textAlign: "center", marginTop: 16 }}>
        <button
          onClick={onBack}
          style={{
            background: "none",
            border: "none",
            color: "var(--bp-gray-500)",
            fontSize: 12,
            cursor: "pointer",
            textDecoration: "underline",
            textUnderlineOffset: 3,
          }}
        >
          ← 미리보기로 돌아가기
        </button>
      </div>
    </div>
  );
}
