"use client";

/** 거래량 바이럴 공유 카드 미리보기 (기획서 §3.5) — 톡방 최적화 세로형 */
export default function ShareCard({
  rows, levelLabel, onClose,
}: {
  rows: { rank: number; name: string; change: string }[];
  levelLabel: string;
  onClose: () => void;
}) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(26,30,35,.4)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: 280, background: "#fff", borderRadius: 16, overflow: "hidden", boxShadow: "0 24px 48px rgba(26,30,35,.24)" }}>
        <div style={{ background: "#1a1e23", color: "#fff", padding: "20px 20px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#06b281" }}>boospatch</span>
            <span style={{ fontSize: 11, color: "rgba(255,255,255,.5)" }}>매주 토요일 업데이트</span>
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 12, letterSpacing: "-.02em" }}>이번 주 거래량<br />급증 TOP</div>
          <div style={{ fontSize: 12, color: "rgba(255,255,255,.55)", marginTop: 4 }}>2026년 7월 2주차 · {levelLabel}</div>
        </div>
        <div style={{ padding: "8px 16px 12px" }}>
          {rows.map((s) => (
            <div key={s.rank} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 4px", borderBottom: "1px solid #f0f2f6" }}>
              <span className="num" style={{ width: 18, fontSize: 13, fontWeight: 800, color: "#06b281" }}>{s.rank}</span>
              <span style={{ flex: 1, fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.name}</span>
              <span className="num" style={{ fontSize: 12.5, fontWeight: 800, color: "#ec432c" }}>{s.change}</span>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", background: "#f8f9fc", borderTop: "1px solid #f0f2f6" }}>
          <span style={{ fontSize: 10, color: "#9a9da2" }}>boospatch.com</span>
          <div style={{ width: 38, height: 38, background: "#fff", border: "1px solid #e4e6ea", borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="26" height="26" viewBox="0 0 26 26"><rect width="26" height="26" fill="#fff" /><g fill="#1a1e23"><rect x="1" y="1" width="8" height="8" /><rect x="3" y="3" width="4" height="4" fill="#fff" /><rect x="17" y="1" width="8" height="8" /><rect x="19" y="3" width="4" height="4" fill="#fff" /><rect x="1" y="17" width="8" height="8" /><rect x="3" y="19" width="4" height="4" fill="#fff" /><rect x="12" y="2" width="2" height="2" /><rect x="14" y="5" width="2" height="2" /><rect x="11" y="8" width="2" height="2" /><rect x="17" y="12" width="2" height="2" /><rect x="21" y="14" width="2" height="2" /><rect x="12" y="17" width="2" height="2" /><rect x="15" y="20" width="2" height="2" /><rect x="19" y="19" width="2" height="2" /><rect x="22" y="22" width="2" height="2" /></g></svg>
          </div>
        </div>
      </div>
    </div>
  );
}
