/* ==========================================================================
   수익률 계산 (기획서 4-3). 서버를 부르지 않고 화면에서 계산한다.
     표면 수익률     = 월 임대 수입 × 12 ÷ 매입가
     대출금          = 매입가 × 대출 비율
     월 이자         = 대출금 × 대출 금리 ÷ 12
     자기자본 수익률 = (월 임대 수입 × 12 − 월 이자 × 12) ÷ (매입가 − 대출금)
   보증금은 자기자본에서 빼지 않는다 (11장 4번 기본값, 캔버스 숫자와 같다).
   금액은 전부 원 단위.
   ========================================================================== */
import { YIELD_DEFAULT } from './constants.ts';

export interface YieldInput {
  price: number | null;       // 매입가
  rent: number | null;        // 월 임대 수입
  deposit: number | null;     // 보증금 (표시만, 계산에는 쓰지 않는다)
  ltvPct: number | null;      // 대출 비율 %
  ratePct: number | null;     // 대출 금리 %
}
export interface YieldResult {
  loan: number | null;
  monthlyInterest: number | null;
  surface: number | null;     // %
  equity: number | null;      // %
  negativeEquityYield: boolean;
}

export function calcYield(i: YieldInput): YieldResult {
  const price = i.price != null && i.price > 0 ? i.price : null;
  const ltv = i.ltvPct != null && i.ltvPct >= 0 ? i.ltvPct / 100 : null;
  const rate = i.ratePct != null && i.ratePct >= 0 ? i.ratePct / 100 : null;
  const loan = price != null && ltv != null ? price * ltv : null;
  const monthlyInterest = loan != null && rate != null ? (loan * rate) / 12 : null;
  const rent = i.rent != null && i.rent >= 0 ? i.rent : null;
  const surface = price != null && rent != null ? ((rent * 12) / price) * 100 : null;
  let equity: number | null = null;
  if (price != null && rent != null && loan != null && monthlyInterest != null && price - loan > 0) {
    equity = ((rent * 12 - monthlyInterest * 12) / (price - loan)) * 100;
  }
  return { loan, monthlyInterest, surface, equity, negativeEquityYield: equity != null && equity < 0 };
}

/** 기본값: 매입가는 추정가, 월 임대 수입은 건물 전체 임대 수입, 보증금은 월세 × 10, 대출 60%, 금리 4.5% */
export function yieldDefaults(estimate: number | null, monthlyIncome: number | null): YieldInput {
  return {
    price: estimate,
    rent: monthlyIncome,
    deposit: monthlyIncome != null ? monthlyIncome * YIELD_DEFAULT.depositMonths : null,
    ltvPct: YIELD_DEFAULT.ltvPct,
    ratePct: YIELD_DEFAULT.ratePct,
  };
}
