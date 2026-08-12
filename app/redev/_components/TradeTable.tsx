'use client';

import { useState } from 'react';
import { COPY, TRADE_PAGE } from '../_lib/constants';
import { eok, ppyShort, tradeSpec } from '../_lib/format';
import type { ZoneTrade } from '../_lib/types';

const GRID = '52px 1fr 76px 84px';

/** 실거래 ÷ 대지공시가 — 재개발에서 감정평가를 가늠할 때 실제로 보는 배율 */
function multiple(price: number, official: number | null): string {
  if (!official) return '';
  return `×${(price / official).toFixed(1)}`;
}

export default function TradeTable({
  trades, loading, onAlert,
}: { trades: ZoneTrade[]; loading: boolean; onAlert: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? trades : trades.slice(0, TRADE_PAGE);
  const rest = trades.length - shown.length;

  return (
    <div style={{ padding: '16px 24px 18px', borderBottom: '1px solid var(--color-gray-100)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 15, fontWeight: 700 }}>실거래</span>
        <span style={{ fontSize: 13, color: 'var(--fg-4)' }}>최근 12개월 · 국토부 신고 기준</span>
        {!loading && trades.length > 0 && (
          <span className="num" style={{ fontSize: 13, color: 'var(--fg-3)', marginLeft: 'auto' }}>
            {trades.length}건
          </span>
        )}
      </div>

      {loading && [1, 2, 3].map((k) => (
        <div key={k} style={{ display: 'grid', gridTemplateColumns: GRID, gap: 8, padding: '10px 0' }}>
          <div className="rv-skel" style={{ height: 14 }} />
          <div className="rv-skel" style={{ height: 14 }} />
          <div className="rv-skel" style={{ height: 14 }} />
          <div className="rv-skel" style={{ height: 14 }} />
        </div>
      ))}

      {!loading && trades.length > 0 && (
        <div>
          <div style={{
            display: 'grid', gridTemplateColumns: GRID, gap: 8, padding: '6px 0',
            borderBottom: '1px solid var(--border-1)', fontSize: 13, color: 'var(--fg-3)',
          }}>
            <span>계약일</span><span>물건</span>
            <span style={{ textAlign: 'right' }}>대지공시</span>
            <span style={{ textAlign: 'right' }}>가격</span>
          </div>
          {shown.map((r, i) => (
            <div key={`${r.d}-${i}`} style={{
              display: 'grid', gridTemplateColumns: GRID, gap: 8, padding: '10px 0',
              borderBottom: '1px solid var(--color-gray-100)', alignItems: 'start',
            }}>
              <span className="num" style={{ fontSize: 14, color: 'var(--fg-3)' }}>{r.d}</span>
              <span>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 500 }}>
                  {r.addr}
                  {r.is_zone_estimated && (
                    <span style={{ fontSize: 12, color: 'var(--fg-4)', fontWeight: 500, marginLeft: 5 }}>구역 내 추정</span>
                  )}
                  {r.t === '토지' && (
                    <span style={{
                      fontSize: 11, fontWeight: 700, color: 'var(--fg-3)', background: 'var(--color-gray-100)',
                      borderRadius: 4, padding: '1px 5px', marginLeft: 5,
                    }}>참고</span>
                  )}
                </span>
                <span className="num" style={{ display: 'block', fontSize: 13, color: 'var(--fg-3)', marginTop: 2 }}>
                  {tradeSpec(r.exclusive_py, r.land_share_py)}
                </span>
              </span>
              <span style={{ textAlign: 'right' }}>
                <span className="num" style={{ display: 'block', fontSize: 14, color: 'var(--fg-2)' }}>
                  {eok(r.official_price_100m, 2)}
                </span>
                <span className="num" style={{ display: 'block', fontSize: 13, color: 'var(--fg-4)', marginTop: 2 }}>
                  {multiple(r.price_100m, r.official_price_100m)}
                </span>
              </span>
              <span style={{ textAlign: 'right' }}>
                <span className="num" style={{ display: 'block', fontSize: 15, fontWeight: 700 }}>{r.price_100m}억</span>
                <span className="num" style={{ display: 'block', fontSize: 13, color: 'var(--fg-3)', marginTop: 2 }}>
                  대지평당 {ppyShort(r.land_ppy_10k)}
                </span>
              </span>
            </div>
          ))}
          {rest > 0 && (
            <button
              type="button" onClick={() => setExpanded(true)} className="rv-hover-gray50"
              style={{
                width: '100%', height: 36, marginTop: 10, border: '1px solid var(--border-1)',
                borderRadius: 8, background: '#ffffff', color: 'var(--fg-2)', fontSize: 14,
                fontWeight: 500, cursor: 'pointer', fontFamily: 'var(--font-sans)',
              }}
            >{COPY.tradeMore(rest)}</button>
          )}
          {expanded && trades.length > TRADE_PAGE && (
            <button
              type="button" onClick={() => setExpanded(false)} className="rv-hover-gray50"
              style={{
                width: '100%', height: 36, marginTop: 10, border: '1px solid var(--border-1)',
                borderRadius: 8, background: '#ffffff', color: 'var(--fg-2)', fontSize: 14,
                fontWeight: 500, cursor: 'pointer', fontFamily: 'var(--font-sans)',
              }}
            >{COPY.tradeLess}</button>
          )}
          <button
            type="button" onClick={onAlert} className="rv-hover-primary"
            style={{
              border: 'none', background: 'none', padding: '10px 0 0', fontSize: 14, fontWeight: 700,
              color: 'var(--color-primary-400)', cursor: 'pointer', fontFamily: 'var(--font-sans)',
            }}
          >실거래 알림 받기</button>
        </div>
      )}

      {!loading && trades.some((t) => t.t === '토지') && (
        <div style={{ fontSize: 12, color: 'var(--fg-4)', marginTop: 8, lineHeight: 1.5 }}>
          {COPY.landTradeNote}
        </div>
      )}

      {!loading && trades.length === 0 && (
        <div style={{ padding: '20px 0 6px', fontSize: 14, color: 'var(--fg-3)', lineHeight: 1.6 }}>
          {COPY.noTrades}
        </div>
      )}
    </div>
  );
}
