/* mock Route Handler 공통 — 응답 지연 300ms (기획서 v1.3 §0) */
export const MOCK_DELAY_MS = 300;

export function delay(ms = MOCK_DELAY_MS) {
  return new Promise((r) => setTimeout(r, ms));
}
