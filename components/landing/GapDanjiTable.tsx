"use client";

/** 평형갭 전용 단지 테이블 — 갭을 이루는 두 평형(소형/대형) 가격을 강조, 전세가·평당가 제외 */
import type { CSSProperties } from "react";

const NAVER = "#03c75a";

export interface GapDanjiRow {
  region: string;
  dong: string;
  name: string;
  households: number;
  age: number;
  smallPy: string;    // 소형 평형 label (예: "25평")
  smallPrice: string; // 소형 실거래가 (예: "3.6억")
  largePy: string;    // 대형 평형 label
  largePrice: string; // 대형 실거래가
  gapAmt: string;     // 갭 금액 (예: "1.3억")
  gapPct: string;     // 갭 % (예: "34%")
  gapColor: string;
  volume: string;
  volBadge: { text: string; bg: string; color: string };
  naverUrl: string;
  pairLabel: string;  // "59㎡↔84㎡"
}

const th: CSSProperties = {
  padding: "11px 12px", textAlign: "right", fontSize: 11.5, fontWeight: 700,
  color: "#63666c", borderBottom: "1px solid #e4e6ea", whiteSpace: "nowrap",
};
const thL: CSSProperties = { ...th, textAlign: "left" };
const thC: CSSProperties = { ...th, textAlign: "center" };
const cell: CSSProperties = { padding: "12px", borderBottom: "1px solid #f0f2f6", whiteSpace: "nowrap" };
const sub: CSSProperties = { fontSize: 10.5, color: "#b7babe", fontWeight: 500, marginTop: 2 };

function NaverBtn({ url }: { url: string }) {
  return (
    <a
      href={url} target="_blank" rel="noopener noreferrer" title="네이버 부동산에서 보기"
      style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        width: 30, height: 30, borderRadius: 8, background: NAVER, color: "#fff",
        fontSize: 15, fontWeight: 900, textDecoration: "none", lineHeight: 1,
      }}
    >
      N
    </a>
  );
}

/** 강조된 평형 가격 셀 (평형 라벨 위, 가격 크게) */
function PriceStack({ py, price }: { py: string; price: string }) {
  return (
    <div style={{ textAlign: "right" }}>
      <div style={{ fontSize: 10.5, color: "#9a9da2", fontWeight: 600 }}>{py}</div>
      <div className="num" style={{ fontSize: 16, fontWeight: 800, color: "#1a1e23", marginTop: 1 }}>{price}</div>
    </div>
  );
}

export default function GapDanjiTable({ rows }: { rows: GapDanjiRow[] }) {
  return (
    <>
      {/* ── 데스크탑 표 ── */}
      <div className="bp-hide-m" style={{ border: "1px solid #e4e6ea", borderRadius: 12, overflow: "hidden", background: "#fff" }}>
        <div className="hscroll">
          <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", minWidth: 860 }}>
            <thead>
              <tr style={{ background: "#f8f9fc" }}>
                <th style={thL}>지역</th>
                <th style={thL}>단지명</th>
                <th style={th}>소형</th>
                <th style={th}>대형</th>
                <th style={{ ...th, background: "#f2f5ff" }}>갭 <span style={{ fontWeight: 500, color: "#b7babe" }}>(대형−소형)</span></th>
                <th style={th}>거래량<span style={{ fontWeight: 500, color: "#b7babe" }}>(평)</span></th>
                <th style={thC} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.name + i}>
                  {/* 지역 */}
                  <td style={{ ...cell, fontSize: 13.5, fontWeight: 700, color: "#1a1e23" }}>
                    {r.dong}
                    <div style={sub}>{r.region}</div>
                  </td>
                  {/* 단지명 */}
                  <td style={{ ...cell, minWidth: 170 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: "#1a1e23" }}>{r.name}</div>
                    <div style={sub}>{r.households.toLocaleString()}세대 · {r.age}년차 · {r.pairLabel}</div>
                  </td>
                  {/* 소형 (강조) */}
                  <td style={cell}><PriceStack py={r.smallPy} price={r.smallPrice} /></td>
                  {/* 대형 (강조) */}
                  <td style={cell}><PriceStack py={r.largePy} price={r.largePrice} /></td>
                  {/* 갭 (최강조) */}
                  <td style={{ ...cell, textAlign: "right", background: "#f7f9ff" }}>
                    <div className="num" style={{ fontSize: 17, fontWeight: 800, color: r.gapColor, lineHeight: 1.1 }}>{r.gapAmt}</div>
                    <span style={{
                      display: "inline-block", marginTop: 4, fontSize: 11, fontWeight: 800,
                      color: r.gapColor, background: r.gapColor + "1a", padding: "1px 7px", borderRadius: 999,
                    }}>
                      {r.gapPct}
                    </span>
                  </td>
                  {/* 거래량 */}
                  <td className="num" style={{ ...cell, textAlign: "right", fontSize: 13.5, fontWeight: 700, color: "#1a1e23" }}>
                    {r.volume}
                    <div style={{ marginTop: 4 }}>
                      <span style={{ fontSize: 10, fontWeight: 700, color: r.volBadge.color, background: r.volBadge.bg, padding: "2px 7px", borderRadius: 5 }}>
                        {r.volBadge.text}
                      </span>
                    </div>
                  </td>
                  {/* 네이버 */}
                  <td style={{ ...cell, textAlign: "center" }}><NaverBtn url={r.naverUrl} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── 모바일 카드 ── */}
      <div className="bp-only-m" style={{ display: "none", flexDirection: "column", gap: 10 }}>
        {rows.map((r, i) => (
          <div key={r.name + i} style={{ background: "#fff", border: "1px solid #e4e6ea", borderRadius: 12, padding: "14px 16px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 12 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 800 }}>{r.name}</div>
                <div style={{ fontSize: 11, color: "#b7babe", marginTop: 2 }}>{r.dong} · {r.region}</div>
                <div style={{ fontSize: 11, color: "#b7babe", marginTop: 1 }}>{r.households.toLocaleString()}세대 · {r.age}년차</div>
              </div>
              <NaverBtn url={r.naverUrl} />
            </div>
            {/* 두 평형 가격 + 갭 강조 */}
            <div style={{ display: "flex", alignItems: "stretch", gap: 8, background: "#f8f9fc", borderRadius: 10, padding: "12px 14px" }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 10.5, color: "#9a9da2", fontWeight: 600 }}>소형 {r.smallPy}</div>
                <div className="num" style={{ fontSize: 17, fontWeight: 800, marginTop: 2 }}>{r.smallPrice}</div>
              </div>
              <div style={{ alignSelf: "center", color: "#c3c6cb", fontSize: 15, fontWeight: 800 }}>→</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 10.5, color: "#9a9da2", fontWeight: 600 }}>대형 {r.largePy}</div>
                <div className="num" style={{ fontSize: 17, fontWeight: 800, marginTop: 2 }}>{r.largePrice}</div>
              </div>
              <div style={{ alignSelf: "center", textAlign: "right", paddingLeft: 8, borderLeft: "1px solid #e4e6ea" }}>
                <div style={{ fontSize: 10.5, color: "#9a9da2", fontWeight: 600 }}>갭</div>
                <div className="num" style={{ fontSize: 17, fontWeight: 800, color: r.gapColor, marginTop: 2 }}>{r.gapAmt}</div>
                <div style={{ fontSize: 11, fontWeight: 800, color: r.gapColor }}>{r.gapPct}</div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, fontSize: 12, color: "#63666c" }}>
              <span>거래량</span>
              <span className="num" style={{ fontWeight: 800, color: "#1a1e23" }}>{r.volume}</span>
              <span style={{ fontSize: 10, fontWeight: 700, color: r.volBadge.color, background: r.volBadge.bg, padding: "1px 6px", borderRadius: 4 }}>{r.volBadge.text}</span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
