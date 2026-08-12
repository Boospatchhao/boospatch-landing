"use client";

/** 내집파인더 스타일 단지 테이블 — 리딩단지 · 평형갭 공용 (데스크탑 표 + 모바일 카드) */
import type { CSSProperties } from "react";
import type { FinderRow } from "@/lib/landing/finder";

const GREEN = "#18997d";   // 실거래가
const PURPLE = "#7c3aed";  // 투자금(갭)
const NAVER = "#03c75a";   // 네이버 N

const th: CSSProperties = {
  padding: "11px 12px", textAlign: "right", fontSize: 11.5, fontWeight: 700,
  color: "#63666c", borderBottom: "1px solid #e4e6ea", whiteSpace: "nowrap",
};
const thL: CSSProperties = { ...th, textAlign: "left" };
const thC: CSSProperties = { ...th, textAlign: "center" };
const td: CSSProperties = {
  padding: "12px", borderBottom: "1px solid #f0f2f6", textAlign: "right",
  fontSize: 13.5, fontWeight: 700, color: "#1a1e23", whiteSpace: "nowrap",
};
const sub: CSSProperties = { fontSize: 10.5, color: "#b7babe", fontWeight: 500, marginTop: 2 };

function HighlightPill({ h }: { h: NonNullable<FinderRow["highlight"]> }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 3, marginTop: 5,
      fontSize: 10.5, fontWeight: 800, color: h.color ?? "#18997d",
      background: (h.color ?? "#18997d") + "18", padding: "2px 7px", borderRadius: 999,
    }}>
      {h.label} {h.value}
    </span>
  );
}

function NaverBtn({ url }: { url: string }) {
  return (
    <a
      href={url} target="_blank" rel="noopener noreferrer"
      title="네이버 부동산에서 보기"
      onClick={(e) => e.stopPropagation()}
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

export default function DanjiFinderTable({ rows }: { rows: FinderRow[] }) {
  return (
    <>
      {/* ── 데스크탑 표 ── */}
      <div className="bp-hide-m" style={{ border: "1px solid #e4e6ea", borderRadius: 12, overflow: "hidden", background: "#fff" }}>
        <div className="hscroll">
          <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", minWidth: 1040 }}>
            <thead>
              <tr style={{ background: "#f8f9fc" }}>
                <th style={thL}>지역</th>
                <th style={thL}>단지명</th>
                <th style={thL}>평형</th>
                <th style={th}>최고가</th>
                <th style={th}>실거래가</th>
                <th style={th}>매매호가</th>
                <th style={th}>전세가</th>
                <th style={th}>평당가</th>
                <th style={th}>투자금<span style={{ fontWeight: 500, color: "#b7babe" }}>(갭)</span></th>
                <th style={th}>거래량<span style={{ fontWeight: 500, color: "#b7babe" }}>(평)</span></th>
                <th style={thC} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.name + i}>
                  {/* 지역 */}
                  <td style={{ ...td, textAlign: "left", fontWeight: 700 }}>
                    {r.dong}
                    <div style={sub}>{r.region}</div>
                  </td>
                  {/* 단지명 */}
                  <td style={{ ...td, textAlign: "left", minWidth: 168 }}>
                    <div style={{ fontSize: 14, fontWeight: 800 }}>{r.name}</div>
                    <div style={sub}>{r.households.toLocaleString()}세대 · {r.age}년차</div>
                    {r.highlight && <HighlightPill h={r.highlight} />}
                  </td>
                  {/* 평형 */}
                  <td style={{ ...td, textAlign: "left" }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800 }}>{r.pyeong}평</div>
                    <div style={sub}>방 {r.rooms} / 화 {r.baths} / {r.structure}</div>
                  </td>
                  {/* 최고가 */}
                  <td className="num" style={td}>
                    {r.highPrice}
                    <div style={sub}>{r.highDate}</div>
                  </td>
                  {/* 실거래가 */}
                  <td className="num" style={{ ...td, color: GREEN }}>
                    {r.realPrice}
                    <div style={sub}>{r.realDate}</div>
                  </td>
                  {/* 매매호가 */}
                  <td className="num" style={td}>{r.askPrice}</td>
                  {/* 전세가 */}
                  <td className="num" style={td}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, justifyContent: "flex-end" }}>
                      {r.jeonsePrice}
                      {r.jeonseReal && (
                        <span style={{ fontSize: 9.5, fontWeight: 700, color: "#9a9da2", background: "#f0f2f6", padding: "1px 4px", borderRadius: 4 }}>실</span>
                      )}
                    </span>
                  </td>
                  {/* 평당가 */}
                  <td className="num" style={td}>
                    {r.ppa}
                    <span style={{ fontSize: 10.5, color: "#b7babe", fontWeight: 500 }}> /평</span>
                  </td>
                  {/* 투자금(갭) */}
                  <td className="num" style={{ ...td, color: PURPLE, fontWeight: 800 }}>{r.gap}</td>
                  {/* 거래량(평) */}
                  <td className="num" style={td}>
                    {r.volume}
                    <div style={{ marginTop: 4 }}>
                      <span style={{ fontSize: 10, fontWeight: 700, color: r.volBadge.color, background: r.volBadge.bg, padding: "2px 7px", borderRadius: 5 }}>
                        {r.volBadge.text}
                      </span>
                    </div>
                  </td>
                  {/* 네이버 */}
                  <td style={{ ...td, textAlign: "center" }}><NaverBtn url={r.naverUrl} /></td>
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
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 800 }}>{r.name}</div>
                <div style={{ fontSize: 11, color: "#b7babe", marginTop: 2 }}>
                  {r.dong} · {r.region} · {r.pyeong}평
                </div>
                <div style={{ fontSize: 11, color: "#b7babe", marginTop: 1 }}>
                  {r.households.toLocaleString()}세대 · {r.age}년차 · 방 {r.rooms}/화 {r.baths}
                </div>
                {r.highlight && <HighlightPill h={r.highlight} />}
              </div>
              <NaverBtn url={r.naverUrl} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "12px 10px", marginTop: 14 }}>
              {[
                { k: "최고가", v: r.highPrice, c: "#1a1e23" },
                { k: "실거래가", v: r.realPrice, c: GREEN },
                { k: "매매호가", v: r.askPrice, c: "#1a1e23" },
                { k: "전세가", v: r.jeonsePrice, c: "#1a1e23" },
                { k: "평당가", v: r.ppa + "/평", c: "#1a1e23" },
                { k: "투자금(갭)", v: r.gap, c: PURPLE },
              ].map((f) => (
                <div key={f.k}>
                  <div style={{ fontSize: 10, color: "#9a9da2" }}>{f.k}</div>
                  <div className="num" style={{ fontSize: 13.5, fontWeight: 800, color: f.c, marginTop: 2 }}>{f.v}</div>
                </div>
              ))}
              <div>
                <div style={{ fontSize: 10, color: "#9a9da2" }}>거래량(평)</div>
                <div className="num" style={{ fontSize: 13.5, fontWeight: 800, marginTop: 2, display: "flex", alignItems: "center", gap: 5 }}>
                  {r.volume}
                  <span style={{ fontSize: 9.5, fontWeight: 700, color: r.volBadge.color, background: r.volBadge.bg, padding: "1px 5px", borderRadius: 4 }}>
                    {r.volBadge.text}
                  </span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
