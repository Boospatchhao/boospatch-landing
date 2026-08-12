/**
 * AI 리포트 데모용 mock 데이터
 * 기획서의 예시값 그대로 사용
 */

export type MockUserData = {
  name: string;
  income: number;       // 만원
  cash: number;         // 만원
  workplace: string;
  commuteMin: number;
};

export type SectionMeta = {
  no: number;
  title: string;
  desc: string;
  badge?: string;
  badgeAccent?: boolean;
};

export const MOCK_USER: MockUserData = {
  name: "박지영",
  income: 5000,
  cash: 35000,
  workplace: "강남역 / 판교역",
  commuteMin: 60,
};

export const REPORT_SECTIONS: SectionMeta[] = [
  {
    no: 1,
    title: "사용자 정보 요약",
    desc: "연봉·자산·DSR·우대조건 정밀 진단",
    badge: "회원님 본인 데이터 기반",
  },
  {
    no: 2,
    title: "자금 플랜",
    desc: "10.15 대출 규제 자동 반영",
    badge: "다음 페이지에서 일부 미리보기 →",
    badgeAccent: true,
  },
  {
    no: 3,
    title: "매수 가능 지역",
    desc: "직장 통근 60분 이내 + 자금 부합 지역",
  },
  {
    no: 4,
    title: "매수 가능 단지 Top10",
    desc: "입지점수(교상자일학) + 상품성(브역대신주초)",
    badge: "3장에서 마스킹 미리보기 제공",
    badgeAccent: true,
  },
  {
    no: 5,
    title: "추천 Top3 + 전문가 근거",
    desc: "강점 2개 / 리스크 2개 / 매수 관점 분석",
  },
  {
    no: 6,
    title: "Top3 단지별 매물 현황",
    desc: "실시간 매물 + 시세 흐름 비교 차트",
  },
];

/* ============================================================
   화면 C — 자금플랜 mock
   ============================================================ */

export type FundingMock = {
  income: number;
  incomeQuintile: string;
  currentDSR: number;
  additionalDSRCapacity: number;
  dsrLimit: number;
  ltvLimit: number;
  isFirstTime: boolean;
  ltvRate: number;
  finalLoanLimit: number;
};

export const MOCK_FUNDING: FundingMock = {
  income: 5000,
  incomeQuintile: "중상위",
  currentDSR: 18.2,
  additionalDSRCapacity: 21.8,
  dsrLimit: 36200,
  ltvLimit: 31500,
  isFirstTime: true,
  ltvRate: 70,
  finalLoanLimit: 31500,
};

export const FUNDING_LOCKED_ITEMS = [
  { title: "부대비용 상세", desc: "취득세·중개수수료·법무사 비용 자동 계산" },
  { title: "최대 매수 가능 금액", desc: "현금 + 대출 + 우대조건 반영" },
  { title: "적정 매수 금액", desc: "월 상환 부담 25% 기준 권장 금액" },
  { title: "월 상환 시뮬레이션", desc: "적정 매수 시 / 최대 매수 시 비교" },
  { title: "자금 부담도 라벨", desc: "여유 / 적정 / 부족 3단계 진단" },
];

/* ============================================================
   화면 D — Top10 mock
   ============================================================ */

export type Top10Item = {
  rank: number;
  nameLength: number;
  priceRange: string;
  commute: number;
};

export type Top10Mock = {
  totalMatchedCount: number;
  maxPurchasePrice: number; // 만원
  top10: Top10Item[];
  regions: { code: string; count: number }[];
  weeklyPurchaseCount: number;
  testimonial: { author: string; summary: string; content: string };
};

export const MOCK_TOP10: Top10Mock = {
  totalMatchedCount: 41,
  maxPurchasePrice: 47500,
  top10: [
    { rank: 1, nameLength: 8, priceRange: "3.9억대", commute: 48 },
    { rank: 2, nameLength: 7, priceRange: "4.1억대", commute: 52 },
    { rank: 3, nameLength: 6, priceRange: "3.5억대", commute: 55 },
    { rank: 4, nameLength: 8, priceRange: "4.3억대", commute: 44 },
    { rank: 5, nameLength: 6, priceRange: "4.2억대", commute: 41 },
    { rank: 6, nameLength: 7, priceRange: "3.7억대", commute: 58 },
    { rank: 7, nameLength: 9, priceRange: "4.5억대", commute: 50 },
    { rank: 8, nameLength: 5, priceRange: "3.8억대", commute: 47 },
    { rank: 9, nameLength: 7, priceRange: "4.0억대", commute: 53 },
    { rank: 10, nameLength: 8, priceRange: "4.4억대", commute: 56 },
  ],
  regions: [
    { code: "A", count: 12 },
    { code: "B", count: 9 },
    { code: "C", count: 8 },
    { code: "D", count: 7 },
    { code: "E", count: 5 },
  ],
  weeklyPurchaseCount: 142,
  testimonial: {
    author: "마포구 김○○님",
    summary: "맞벌이 / 강남 직주근접 / 4억대",
    content: "공인중개사도 모르는 정보가 있었다",
  },
};

/* ============================================================
   화면 E — 결제 mock
   ============================================================ */

export type PricingProduct = {
  code: "basic" | "expert" | "call" | "zoom" | "inperson";
  price: number;
  name: string;
  oneliner: string;
  includes: string[];
  sla: string;
  recommended?: boolean;
  premium?: boolean;
  popular?: boolean;
  remainingLabel?: string;
  remainingCount?: number;
  social: string;
};

export const MOCK_PRODUCTS: PricingProduct[] = [
  {
    code: "expert",
    price: 70000,
    name: "AI 레포트 + 전문가 검토",
    oneliner: "AI 분석 + 전문가가 직접 검토 코멘트 작성",
    includes: [
      "AI 레포트 32페이지 6섹션 전체",
      "전문가 검토 코멘트 (Top3 단지)",
      "리스크 / 매수 타이밍 의견",
      "Q&A 1회 (이메일)",
    ],
    sla: "다음 영업일 18시까지 (지연 시 전액 환불)",
    recommended: true,
    remainingLabel: "오늘 잔여",
    remainingCount: 5,
    social: "이번 주 12명이 전문가 검토를 받았어요",
  },
  {
    code: "basic",
    price: 30000,
    name: "AI 레포트",
    oneliner: "회원님 조건 기반 AI 자동 분석",
    includes: [
      "AI 레포트 32페이지 6섹션 전체",
      "매수 가능 단지 Top10 전체 공개",
      "권역별 매칭 결과",
      "10분 내 즉시 열람",
    ],
    sla: "결제 후 10분 내 열람",
    popular: true,
    social: "이번 주 87명이 AI 레포트를 받았어요",
  },
  {
    code: "call",
    price: 150000,
    name: "위 + 전화 상담 30분",
    oneliner: "전문가와 1:1 전화 상담",
    includes: [
      "AI 레포트 + 전문가 검토 (7만원 상품 포함)",
      "전화 상담 30분",
      "상담 녹취 파일 제공",
      "차감 정책 적용 가능",
    ],
    sla: "결제 후 24시간 내 일정 확정",
    remainingLabel: "이번 주 잔여",
    remainingCount: 4,
    social: "이번 달 18명이 전화 상담을 받았어요",
  },
  {
    code: "zoom",
    price: 400000,
    name: "위 + 줌 상담 60분",
    oneliner: "화면 공유 + 자료 보면서 깊이 있는 상담",
    includes: [
      "전화 상담 상품 모두 포함",
      "줌 상담 60분",
      "상담 녹화 영상 제공",
      "맞춤 매수 시나리오 작성",
    ],
    sla: "결제 후 24시간 내 일정 확정",
    remainingLabel: "이번 주 잔여",
    remainingCount: 3,
    social: "이번 달 7명이 줌 상담을 받았어요",
  },
  {
    code: "inperson",
    price: 500000,
    name: "위 + 대면 상담 60분",
    oneliner: "강남 사무실에서 직접 만나서 상담",
    includes: [
      "줌 상담 상품 모두 포함",
      "대면 상담 60분 (강남)",
      "임장 동선 추천",
      "당일 매수 의사결정 지원",
    ],
    sla: "결제 후 24시간 내 일정 확정",
    premium: true,
    remainingLabel: "이번 주 잔여",
    remainingCount: 1,
    social: "이번 달 3명이 대면 상담을 받았어요",
  },
];

export type RefundRow = { state: string; rate: string; tone: "good" | "warn" | "bad" };

export const REFUND_POLICY: RefundRow[] = [
  { state: "데이터 미열람 24시간 내", rate: "100%", tone: "good" },
  { state: "열람 후 미사용 7일 내", rate: "50%", tone: "warn" },
  { state: "매칭 단지 0건 (시스템 결과)", rate: "100%", tone: "good" },
  { state: "AI 생성 실패·SLA 초과", rate: "100%", tone: "good" },
  { state: "7만원 — 다음 영업일 18시 초과", rate: "100%", tone: "good" },
  { state: "50만원 — 일정 3회 이상 변경", rate: "70%", tone: "warn" },
  { state: "7일 초과 사용", rate: "0%", tone: "bad" },
];
