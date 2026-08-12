/**
 * 부스패치 랜딩 v2 — 공용 데이터 · 헬퍼
 * 「부스패치 랜딩.dc.html」 프로토타입의 데이터/로직 레이어를 TS로 이식.
 * 실 데이터 연동 전까지 모든 수치는 결정론적 목데이터(seed 기반)로 생성됨.
 */

/* ============================ 타입 ============================ */
export type MetricKey = "price" | "listings" | "volume" | "urgent" | "field";
export type HotDir = "up" | "down" | "high";

export interface MetricDef {
  label: string;
  unit: string;
  hot: HotDir;
  info: string;
  rankTitle: string;
  signed: boolean;
  dec: number;
  star?: boolean;
}

export interface SidoDef {
  key: string;
  name: string;
  col: number;
  row: number;
  price: number;
  listings: number;
  volume: number;
  urgent: number;
  field: number;
}

/* ============================ 지표 (온도 매핑) ============================ */
export const METRICS: Record<MetricKey, MetricDef> = {
  price: { label: "가격지수", unit: "%", hot: "up", info: "매매가격지수 주간 변동률. 상승=뜨거움(레드)", rankTitle: "상승률 상위", signed: true, dec: 2 },
  listings: { label: "매물수", unit: "%", hot: "down", info: "매물수 증감률. 감소=뜨거움(레드)", rankTitle: "매물 감소 상위", signed: true, dec: 1 },
  volume: { label: "거래량", unit: "%", hot: "up", info: "거래량 증감률(평년 대비). 증가=뜨거움(레드)", rankTitle: "거래 증가 상위", signed: true, dec: 1 },
  urgent: { label: "급매율", unit: "%p", hot: "down", info: "급매율 변동. 감소=강세=뜨거움(레드)", rankTitle: "급매 감소 상위", signed: true, dec: 2 },
  field: { label: "현장지수", unit: "점", hot: "high", info: "현장지수 = 호가·매물·급매율 가중합 (0~100)", rankTitle: "현장지수 상위", signed: false, dec: 0, star: true },
};
export const SUB_ORDER: MetricKey[] = ["price", "listings", "volume", "urgent", "field"];

/* ============================ 지리 (17 시도) ============================ */
export const SIDO: SidoDef[] = [
  { key: "GG", name: "경기", col: 2, row: 0, price: 0.22, listings: -9.2, volume: 14.0, urgent: -0.4, field: 52 },
  { key: "GW", name: "강원", col: 3, row: 0, price: -0.05, listings: 3.1, volume: -4.0, urgent: 0.3, field: 33 },
  { key: "IC", name: "인천", col: 1, row: 1, price: 0.15, listings: -6.0, volume: 9.0, urgent: -0.2, field: 61 },
  { key: "SEO", name: "서울", col: 2, row: 1, price: 0.48, listings: -13.5, volume: 22.0, urgent: -0.9, field: 78 },
  { key: "CN", name: "충남", col: 1, row: 2, price: -0.02, listings: 2.0, volume: 1.0, urgent: 0.1, field: 41 },
  { key: "SJ", name: "세종", col: 2, row: 2, price: -0.12, listings: 8.4, volume: -8.0, urgent: 0.5, field: 29 },
  { key: "CB", name: "충북", col: 3, row: 2, price: 0.03, listings: -1.2, volume: 2.0, urgent: -0.1, field: 44 },
  { key: "GB", name: "경북", col: 4, row: 2, price: -0.18, listings: 6.5, volume: -11.0, urgent: 0.6, field: 24 },
  { key: "JB", name: "전북", col: 1, row: 3, price: -0.09, listings: 3.4, volume: -3.0, urgent: 0.2, field: 37 },
  { key: "DJ", name: "대전", col: 2, row: 3, price: 0.08, listings: -2.5, volume: 4.0, urgent: -0.2, field: 57 },
  { key: "DG", name: "대구", col: 4, row: 3, price: -0.25, listings: 11.0, volume: -14.0, urgent: 0.8, field: 16 },
  { key: "GJ", name: "광주", col: 1, row: 4, price: -0.06, listings: 2.2, volume: -2.0, urgent: 0.1, field: 34 },
  { key: "JN", name: "전남", col: 2, row: 4, price: -0.14, listings: 4.8, volume: -6.0, urgent: 0.4, field: 31 },
  { key: "GN", name: "경남", col: 3, row: 4, price: -0.11, listings: 5.1, volume: -7.0, urgent: 0.3, field: 35 },
  { key: "US", name: "울산", col: 4, row: 4, price: 0.02, listings: -1.0, volume: 1.0, urgent: -0.1, field: 48 },
  { key: "BS", name: "부산", col: 3, row: 5, price: -0.15, listings: 5.6, volume: -9.0, urgent: 0.5, field: 23 },
  { key: "JJ", name: "제주", col: 1, row: 5.35, price: -0.2, listings: 6.0, volume: -10.0, urgent: 0.4, field: 20 },
];

/** 시도 짧은이름 → { code(2자리), full(TopoJSON name) } — 실지도 매핑용 */
export const SIDO_GEO: Record<string, { code: string; full: string }> = {
  서울: { code: "11", full: "서울특별시" },
  부산: { code: "21", full: "부산광역시" },
  대구: { code: "22", full: "대구광역시" },
  인천: { code: "23", full: "인천광역시" },
  광주: { code: "24", full: "광주광역시" },
  대전: { code: "25", full: "대전광역시" },
  울산: { code: "26", full: "울산광역시" },
  세종: { code: "29", full: "세종특별자치시" },
  경기: { code: "31", full: "경기도" },
  강원: { code: "32", full: "강원도" },
  충북: { code: "33", full: "충청북도" },
  충남: { code: "34", full: "충청남도" },
  전북: { code: "35", full: "전라북도" },
  전남: { code: "36", full: "전라남도" },
  경북: { code: "37", full: "경상북도" },
  경남: { code: "38", full: "경상남도" },
  제주: { code: "39", full: "제주특별자치도" },
};
export const SIDO_FULL_TO_SHORT: Record<string, string> = Object.fromEntries(
  Object.entries(SIDO_GEO).map(([short, v]) => [v.full, short])
);

export const SIGUNGU_NAMES: Record<string, string[]> = {
  SEO: ["강남구", "서초구", "송파구", "용산구", "성동구", "마포구", "양천구", "영등포구", "강동구", "노원구"],
  GG: ["성남 분당구", "과천시", "하남시", "수원 영통구", "화성시", "용인 수지구", "안양 동안구", "광명시", "고양 일산동구", "남양주시"],
  IC: ["연수구", "서구", "부평구", "남동구", "미추홀구"],
  BS: ["해운대구", "수영구", "동래구", "남구", "연제구"],
  DG: ["수성구", "달서구", "중구", "북구"],
  DJ: ["유성구", "서구", "중구"],
  SJ: ["세종시"],
  GW: ["춘천시", "원주시", "강릉시", "속초시"],
  CB: ["청주 흥덕구", "청주 상당구", "충주시", "제천시"],
  CN: ["천안 서북구", "천안 동남구", "아산시", "서산시"],
  JB: ["전주 완산구", "전주 덕진구", "군산시", "익산시"],
  JN: ["여수시", "순천시", "목포시", "광양시"],
  GB: ["포항 남구", "구미시", "경주시", "안동시"],
  GN: ["창원 성산구", "창원 의창구", "김해시", "진주시"],
  US: ["남구", "중구", "북구", "동구"],
  GJ: ["서구", "남구", "북구", "광산구"],
  JJ: ["제주시", "서귀포시"],
};

/* ============================ 급지 (권역·등급) ============================ */
export interface KwonDef { name: string; sido: string[]; bias: number; }
export const KWON: KwonDef[] = [
  { name: "수도권", sido: ["서울", "경기", "인천"], bias: 1.5 },
  { name: "충청권", sido: ["대전", "세종", "충남", "충북"], bias: 3.1 },
  { name: "영남권", sido: ["부산", "대구", "울산", "경남", "경북"], bias: 3.4 },
  { name: "호남권", sido: ["광주", "전남", "전북"], bias: 3.8 },
  { name: "강원·제주", sido: ["강원", "제주"], bias: 4.2 },
];
export const SIDO_TWEAK: Record<string, number> = { 서울: -0.4, 경기: 0.6, 인천: 0.9, 부산: -0.4, 대구: 0.0, 대전: -0.2, 세종: -0.5 };
export const GRADE_C = [null, "#06b281", "#12a588", "#57b596", "#8b979c", "#b9bec2"] as const;
export const GRADE_TINT = [null, "#e7f8f4", "#eef7f4", "#f2f7f5", "#f4f6f7", "#f7f8fa"] as const;
export const GRADE_NAME = [null, "최고급지", "상급지", "중급지", "하급지", "외곽급지"] as const;
export const DONG_POOL = ["역삼동", "대치동", "삼성동", "청담동", "논현동", "도곡동", "개포동", "일원동", "수서동", "자곡동"];
export const BUILDER = ["래미안", "자이", "푸르지오", "e편한세상", "더샵", "아이파크", "힐스테이트", "롯데캐슬", "센트럴", "포레온"];

/* ============================ 평형갭 ============================ */
export interface GapPair { key: string; label: string; s: string; l: string; }
export const GAP_PAIRS: GapPair[] = [
  { key: "49_59", label: "49㎡↔59㎡", s: "15평", l: "25평" },
  { key: "59_84", label: "59㎡↔84㎡", s: "25평", l: "34평" },
  { key: "84_114", label: "84㎡↔114㎡", s: "34평", l: "46평" },
];
export interface GapRow { name: string; addr: string; sido: string; sg: string; small: number; large: number; }
export const GAP_DATA: Record<string, GapRow[]> = {
  "49_59": [
    { name: "헬리오시티", addr: "서울 송파구 가락동", sido: "서울", sg: "송파구", small: 14.8, large: 18.5 },
    { name: "마포래미안푸르지오", addr: "서울 마포구 아현동", sido: "서울", sg: "마포구", small: 12.4, large: 15.2 },
    { name: "광교센트럴자이", addr: "경기 수원시 이의동", sido: "경기", sg: "수원 영통구", small: 9.6, large: 11.5 },
    { name: "송도더샵퍼스트파크", addr: "인천 연수구 송도동", sido: "인천", sg: "연수구", small: 7.8, large: 9.2 },
    { name: "해운대두산위브", addr: "부산 해운대구 우동", sido: "부산", sg: "해운대구", small: 8.5, large: 10.4 },
  ],
  "59_84": [
    { name: "헬리오시티", addr: "서울 송파구 가락동", sido: "서울", sg: "송파구", small: 18.5, large: 24.8 },
    { name: "마포래미안푸르지오", addr: "서울 마포구 아현동", sido: "서울", sg: "마포구", small: 15.2, large: 19.2 },
    { name: "판교푸르지오그랑블", addr: "경기 성남시 백현동", sido: "경기", sg: "성남 분당구", small: 22.0, large: 29.5 },
    { name: "광교센트럴자이", addr: "경기 수원시 이의동", sido: "경기", sg: "수원 영통구", small: 11.5, large: 14.6 },
    { name: "송도더샵퍼스트파크", addr: "인천 연수구 송도동", sido: "인천", sg: "연수구", small: 9.2, large: 11.8 },
    { name: "위례자이", addr: "경기 하남시 학암동", sido: "경기", sg: "하남시", small: 11.8, large: 14.6 },
    { name: "해운대두산위브", addr: "부산 해운대구 우동", sido: "부산", sg: "해운대구", small: 10.4, large: 13.2 },
  ],
  "84_114": [
    { name: "아크로리버파크", addr: "서울 서초구 반포동", sido: "서울", sg: "서초구", small: 52.0, large: 68.0 },
    { name: "래미안대치팰리스", addr: "서울 강남구 대치동", sido: "서울", sg: "강남구", small: 38.5, large: 49.0 },
    { name: "판교푸르지오그랑블", addr: "경기 성남시 백현동", sido: "경기", sg: "성남 분당구", small: 29.5, large: 38.0 },
    { name: "과천위버필드", addr: "경기 과천시 별양동", sido: "경기", sg: "과천시", small: 23.4, large: 30.0 },
    { name: "송도더샵퍼스트파크", addr: "인천 연수구 송도동", sido: "인천", sg: "연수구", small: 11.8, large: 15.0 },
    { name: "해운대엘시티", addr: "부산 해운대구 중동", sido: "부산", sg: "해운대구", small: 20.0, large: 27.5 },
  ],
};

/* ============================ 순수 헬퍼 ============================ */
/** 결정론적 난수 (seed → 0..1 생성기) */
export function rng(seed: number): () => number {
  let s = seed % 233280;
  if (s < 0) s += 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}
export function lerpHex(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return "#" + pa.map((x, i) => Math.round(x + (pb[i] - x) * t).toString(16).padStart(2, "0")).join("");
}
export function seedOf(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 99991;
  return h;
}
export function sidoKey(name: string): string | null {
  const s = SIDO.find((x) => x.name === name);
  return s ? s.key : null;
}
export function kwonOf(sido: string): KwonDef | undefined {
  return KWON.find((k) => k.sido.includes(sido));
}
export function sigunguOf(sido: string): string[] {
  const k = sidoKey(sido);
  return (k && SIGUNGU_NAMES[k]) || [sido + " 중구", sido + " 동구"];
}
export function gradeOf(sido: string, sg: string): number {
  const k = kwonOf(sido);
  const r = rng(seedOf(sido + sg));
  const bias = (k ? k.bias : 3) + (SIDO_TWEAK[sido] || 0) + (r() - 0.5) * 3.0;
  return Math.max(1, Math.min(5, Math.round(bias)));
}
export function ppaOf(sido: string, sg: string): number {
  const g = gradeOf(sido, sg);
  const r = rng(seedOf(sg + sido) + 9);
  return [0, 1.35, 0.82, 0.52, 0.33, 0.21][g] * (0.85 + r() * 0.32);
}
export interface LeafSg { kwon: string; sido: string; sg: string; grade: number; ppa: number; }
/** scope: []=전국 / [권역] / [권역,시도] 하위의 시군구 리프 */
export function leafSigungu(scope: string[]): LeafSg[] {
  const out: LeafSg[] = [];
  const kwons = scope.length >= 1 ? KWON.filter((k) => k.name === scope[0]) : KWON;
  kwons.forEach((k) => {
    const sidos = scope.length >= 2 ? k.sido.filter((s) => s === scope[1]) : k.sido;
    sidos.forEach((sido) =>
      sigunguOf(sido).forEach((sg) => out.push({ kwon: k.name, sido, sg, grade: gradeOf(sido, sg), ppa: ppaOf(sido, sg) }))
    );
  });
  return out;
}

/** 온도: -1(cold/blue) .. +1(hot/red) */
export function heat(metric: MetricKey, v: number): number {
  const m = METRICS[metric];
  if (m.hot === "high") return Math.max(-1, Math.min(1, (v - 50) / 45));
  let base: number;
  if (metric === "price") base = v / 0.45;
  else if (metric === "listings") base = -v / 13;
  else if (metric === "volume") base = v / 20;
  else base = -v / 0.8; // urgent
  return Math.max(-1, Math.min(1, base));
}
export function heatColor(h: number): string {
  const e = Math.sqrt(Math.abs(h));
  return h >= 0 ? lerpHex("#eef1f5", "#ec432c", e) : lerpHex("#eef1f5", "#2f6fe0", e);
}
export function fmtMetric(metric: MetricKey, v: number): string {
  const m = METRICS[metric];
  if (!m.signed) return Math.round(v) + "";
  return (v > 0 ? "+" : "") + v.toFixed(m.dec);
}
/** 증감 색 (상승=그린 / 하락=레드) */
export function deltaColor(v: number): string {
  return v > 0.0001 ? "#06b281" : v < -0.0001 ? "#ec432c" : "#9a9da2";
}
export function regionField(name: string): number {
  const s = SIDO.find((x) => x.name === name);
  return s ? s.field : 50;
}

export interface LevelItem { key: string; name: string; val: number; sido?: SidoDef; col?: number; row?: number; parentSido?: string; }

/** 시군구 단위 결정론적 지표값 — 지도·랭킹이 동일 값을 공유하도록 단일 소스로 사용 */
export function sigunguValue(sidoKeyCode: string, name: string, metric: MetricKey): number {
  const sido = SIDO.find((s) => s.key === sidoKeyCode);
  if (!sido) return 0;
  const r = rng(seedOf(sido.key + name + metric));
  const jitter = r() - 0.45; // 첫 번째 난수 (비-field 지표에서 사용)
  const base = sido[metric];
  return metric === "field"
    ? Math.max(8, Math.min(96, base + (r() - 0.4) * 40)) // 두 번째 난수
    : base * (1 + jitter * 1.6) + jitter * (metric === "price" ? 0.15 : metric === "urgent" ? 0.3 : 6);
}

/** 현재 드릴 레벨(path)에 해당하는 지역 아이템 + 지표값 */
export function currentItems(path: string[], metric: MetricKey): LevelItem[] {
  if (path.length === 0) {
    return SIDO.map((s) => ({ key: s.key, name: s.name, val: s[metric], sido: s, col: s.col, row: s.row }));
  }
  if (path.length === 1) {
    const sido = SIDO.find((s) => s.name === path[0] || s.key === path[0])!;
    const names = SIGUNGU_NAMES[sido.key] || [1, 2, 3, 4, 5].map((i) => sido.name + " " + i + "구");
    return names.map((nm) => ({
      key: sido.key + ":" + nm,
      name: nm,
      val: sigunguValue(sido.key, nm, metric),
      parentSido: sido.name,
    }));
  }
  // 읍면동
  const sidoNm = path[0], sgNm = path[1];
  const seed = seedOf(sidoNm + sgNm + metric);
  const r = rng(seed);
  const n = 6 + Math.floor(r() * 3);
  return Array.from({ length: n }, (_, i) => {
    const dong = DONG_POOL[i % DONG_POOL.length];
    const base = SIDO.find((s) => s.name === sidoNm)![metric];
    const val =
      metric === "field"
        ? Math.max(6, Math.min(98, base + (r() - 0.4) * 46))
        : base * (1 + (r() - 0.4) * 2) + (r() - 0.5) * (metric === "price" ? 0.2 : metric === "urgent" ? 0.4 : 8);
    return { key: sgNm + ":" + dong + i, name: dong, val };
  });
}
