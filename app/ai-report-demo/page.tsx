"use client";

import { useState } from "react";
import DemoNav from "./_components/DemoNav";
import ProgressChecklist, { type ScreenKey } from "./_components/ProgressChecklist";
import ScreenA from "./_components/ScreenA";
import ScreenB from "./_components/ScreenB";
import ScreenC from "./_components/ScreenC";
import ScreenD from "./_components/ScreenD";
import ScreenE from "./_components/ScreenE";
import { MOCK_USER } from "./_lib/mockData";

export default function AIReportDemoPage() {
  const [screen, setScreen] = useState<ScreenKey>("A");
  const [entryProduct, setEntryProduct] = useState<"basic" | "expert">("expert");

  // 화면 전환 시 컴포넌트 재마운트로 애니메이션/상태 리셋
  const [nonce, setNonce] = useState(0);

  const goTo = (next: ScreenKey) => {
    setScreen(next);
    setNonce((n) => n + 1);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "auto" });
  };

  const goToPay = (product: "basic" | "expert") => {
    setEntryProduct(product);
    goTo("E");
  };

  return (
    <div style={{ background: "var(--bp-gray-50)", minHeight: "100vh" }}>
      <DemoNav current={screen} onSelect={goTo} />

      <div
        style={{
          maxWidth: 1280,
          margin: "0 auto",
          padding: "32px 24px 96px",
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) 320px",
          gap: 32,
          alignItems: "start",
        }}
      >
        {/* 좌측 메인 영역 */}
        <main
          style={{
            background: "#fff",
            border: "1px solid var(--bp-gray-200)",
            borderRadius: 16,
            overflow: "hidden",
          }}
        >
          {screen === "A" && (
            <ScreenA key={`A-${nonce}`} user={MOCK_USER} onNext={() => goTo("B")} />
          )}
          {screen === "B" && (
            <ScreenB key={`B-${nonce}`} user={MOCK_USER} onNext={() => goTo("C")} />
          )}
          {screen === "C" && (
            <ScreenC key={`C-${nonce}`} user={MOCK_USER} onNext={() => goTo("D")} />
          )}
          {screen === "D" && (
            <ScreenD key={`D-${nonce}`} user={MOCK_USER} onPay={goToPay} />
          )}
          {screen === "E" && (
            <ScreenE key={`E-${nonce}`} initialProduct={entryProduct} onBack={() => goTo("D")} />
          )}
        </main>

        {/* 우측 사이드바 */}
        <ProgressChecklist screen={screen} />
      </div>
    </div>
  );
}
