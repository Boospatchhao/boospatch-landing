/**
 * 내집파인더 스타일 단지 행 — 리딩단지 · 평형갭 테이블 공용
 * 실 DB 연동 전까지 seed 기반 결정론적 목데이터.
 */
import { seedOf, rng } from "./data";

export interface FinderHighlight {
  label: string;   // 예: "리딩", "갭"
  value: string;   // 예: "92", "18%"
  color?: string;
}

export interface FinderRow {
  sido: string;
  sigungu: string;
  region: string;      // "경기 부천시 원미구"
  dong: string;        // "상동"
  name: string;
  households: number;
  age: number;
  pyeong: number;
  rooms: number;
  baths: number;
  structure: string;   // 계단식 / 복도식
  highPrice: string;   // 최고가 "5.0억"
  highDate: string;    // "2022.05"
  realPrice: string;   // 실거래가 "4.1억"
  realDate: string;    // "2026.06"
  askPrice: string;    // 매매호가 "4.2억"
  jeonsePrice: string; // 전세가 "3.0억"
  jeonseReal: boolean; // "실" 태그
  ppa: string;         // 평당가 "1,822만"
  gap: string;         // 투자금(갭) "1.1억"
  volume: string;      // 거래량 "월 2.1건"
  volBadge: { text: string; bg: string; color: string };
  naverUrl: string;
  highlight?: FinderHighlight;
}

export function buildFinderRow(
  seedStr: string,
  p: {
    sido: string;
    sigungu: string;
    dong: string;
    name: string;
    pyeong?: number;
    highlight?: FinderHighlight;
  }
): FinderRow {
  const r = rng(seedOf(seedStr));
  const PYS = [21, 23, 24, 25, 26, 32, 34];
  const pyeong = p.pyeong ?? PYS[Math.floor(r() * PYS.length)];
  const households = 400 + Math.floor(r() * 1000);
  const age = 18 + Math.floor(r() * 22);
  const rooms = pyeong < 25 ? (r() < 0.4 ? 2 : 3) : 3;
  const baths = pyeong < 30 ? 1 : 2;
  const structure = r() < 0.55 ? "계단식" : "복도식";

  const high = 4.2 + r() * 3.2;             // 억
  const real = high * (0.76 + r() * 0.16);  // 실거래가
  const ask = real * (0.97 + r() * 0.06);   // 매매호가
  const jeonse = ask * (0.58 + r() * 0.16); // 전세가
  const ppaMan = Math.round((ask * 10000) / pyeong);
  const gap = Math.max(0.3, ask - jeonse);
  const vol = 1.2 + r() * 2.6;
  const jeonseReal = r() < 0.4;

  const hy = 2021 + Math.floor(r() * 2);
  const hm = 1 + Math.floor(r() * 12);
  const rm = 4 + Math.floor(r() * 4);
  const eok = (v: number) => v.toFixed(1) + "억";
  const good = vol >= 2.4;

  return {
    sido: p.sido,
    sigungu: p.sigungu,
    region: (p.sido + " " + p.sigungu).trim(),
    dong: p.dong,
    name: p.name,
    households,
    age,
    pyeong,
    rooms,
    baths,
    structure,
    highPrice: eok(high),
    highDate: hy + "." + String(hm).padStart(2, "0"),
    realPrice: eok(real),
    realDate: "2026." + String(rm).padStart(2, "0"),
    askPrice: eok(ask),
    jeonsePrice: eok(jeonse),
    jeonseReal,
    ppa: ppaMan.toLocaleString() + "만",
    gap: eok(gap),
    volume: "월 " + vol.toFixed(1) + "건",
    volBadge: good
      ? { text: "좋음", bg: "#e7f8f4", color: "#18997d" }
      : { text: "보통", bg: "#eef2fb", color: "#5b7fd6" },
    naverUrl: "https://m.land.naver.com/search/result/" + encodeURIComponent(p.name),
    highlight: p.highlight,
  };
}
