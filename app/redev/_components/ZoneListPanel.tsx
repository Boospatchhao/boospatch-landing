'use client';

import { BIZ_TYPE, BIZ_TYPE_SHORT, COPY, ZONE_SORTS } from '../_lib/constants';
import { eok, ppyShort } from '../_lib/format';
import { BoospatchLogo, SearchIcon } from './icons';
import type { Zone } from '../_lib/types';

export type ZoneSortKey = (typeof ZONE_SORTS)[number]['k'];

interface Props {
  zones: Zone[];
  loading: boolean;
  q: string;
  onQ: (v: string) => void;
  sort: ZoneSortKey;
  onSort: (k: ZoneSortKey) => void;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
  onOpenAnalyzer: () => void;
}

export default function ZoneListPanel({
  zones, loading, q, onQ, sort, onSort, onHover, onSelect, onOpenAnalyzer,
}: Props) {
  return (
    <div style={{
      width: 360, flex: '0 0 360px', height: '100%', display: 'flex', flexDirection: 'column',
      borderRight: '1px solid var(--border-1)', background: '#ffffff', zIndex: 2,
    }}>
      {/* 브랜드 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 20px 12px' }}>
        <BoospatchLogo height={20} />
        <span style={{
          fontSize: 15, fontWeight: 700, color: 'var(--fg-2)',
          borderLeft: '1px solid var(--border-1)', paddingLeft: 10,
        }}>재개발·재건축 지도</span>
      </div>

      {/* 검색 + 분석기 진입 */}
      <div style={{ padding: '0 20px 12px' }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8, height: 40, padding: '0 12px',
          border: '1px solid var(--border-1)', borderRadius: 8, background: '#ffffff',
        }}>
          <SearchIcon />
          <input
            type="text" placeholder="지역·구역명 검색" value={q}
            onChange={(e) => onQ(e.target.value)}
            style={{ border: 'none', outline: 'none', flex: 1, fontSize: 16, color: 'var(--fg-1)', background: 'transparent' }}
          />
        </div>
        <button
          type="button" onClick={onOpenAnalyzer} className="rv-hover-primary"
          style={{
            border: 'none', background: 'none', padding: '8px 2px 0', fontSize: 13,
            fontWeight: 700, color: 'var(--color-primary-400)', cursor: 'pointer', fontFamily: 'var(--font-sans)',
          }}
        >보고 있는 매물이 있나요? 사업성 분석하기 →</button>
      </div>

      {/* 카운트 + 정렬 */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 20px 10px', borderBottom: '1px solid var(--border-1)',
      }}>
        <span style={{ fontSize: 14, color: 'var(--fg-3)' }}>
          구역 <span className="num" style={{ fontWeight: 700, color: 'var(--fg-1)' }}>{zones.length}</span>
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {ZONE_SORTS.map((o) => (
            <button
              key={o.k} type="button" onClick={() => onSort(o.k)}
              style={{
                border: 'none', background: 'none', padding: 0, fontSize: 14,
                fontFamily: 'var(--font-sans)', cursor: 'pointer',
                color: sort === o.k ? 'var(--color-gray-900)' : 'var(--color-gray-400)',
                fontWeight: sort === o.k ? 700 : 500,
              }}
            >{o.label}</button>
          ))}
        </div>
      </div>

      {/* 리스트 */}
      <div className="rv-scroll">
        {loading && [1, 2, 3, 4, 5].map((k) => (
          <div key={k} style={{ padding: '14px 20px', borderBottom: '1px solid var(--color-gray-100)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div className="rv-skel" style={{ width: 34, height: 18 }} />
              <div className="rv-skel" style={{ width: 120, height: 14 }} />
            </div>
            <div className="rv-skel" style={{ width: 110, height: 11, marginTop: 7 }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 11 }}>
              <div className="rv-skel" style={{ width: 170, height: 12 }} />
              <div className="rv-skel" style={{ width: 44, height: 12 }} />
            </div>
          </div>
        ))}

        {!loading && zones.length === 0 && (
          <div style={{ padding: '48px 20px', textAlign: 'center', fontSize: 15, color: 'var(--fg-3)', lineHeight: 1.6 }}>
            {COPY.noResults.split('\n').map((line, i) => (
              <span key={i}>{line}{i === 0 && <br />}</span>
            ))}
          </div>
        )}

        {!loading && zones.map((z) => {
          const t = BIZ_TYPE[z.biz_type];
          return (
            <div
              key={z.zone_id} className="rv-hover-gray50"
              onMouseEnter={() => onHover(z.zone_id)}
              onMouseLeave={() => onHover(null)}
              onClick={() => onSelect(z.zone_id)}
              style={{
                padding: '14px 20px', borderBottom: '1px solid var(--color-gray-100)',
                cursor: 'pointer', transition: 'background 120ms',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{
                  fontSize: 13, fontWeight: 700, color: '#ffffff', background: t.color,
                  borderRadius: 4, padding: '2px 6px', flexShrink: 0,
                }}>{BIZ_TYPE_SHORT[z.biz_type]}</span>
                <span style={{ fontSize: 16, fontWeight: 700 }}>{z.name}</span>
                <span style={{ fontSize: 13, color: 'var(--fg-4)' }}>
                  {z.boundary_kind === 'estimated' ? `· ${COPY.estBoundary}` : ''}
                </span>
              </div>
              <div style={{ fontSize: 14, color: 'var(--fg-3)', marginTop: 4 }}>
                {z.progress.current_status.label}
                {z.progress.current_status.date ? ` · ${z.progress.current_status.date}` : ''}
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 8 }}>
                <span className="num" style={{ fontSize: 15, color: 'var(--fg-1)' }}>
                  최근 <b>{eok(z.list_meta.last_trade_price_100m, 1)}</b>
                  {' · 전용평당 '}<b>{ppyShort(z.list_meta.exclusive_ppy_10k)}</b>
                  {' · 대지평당 '}<b>{ppyShort(z.list_meta.land_ppy_10k)}</b>
                </span>
                <span className="num" style={{ fontSize: 14, color: 'var(--fg-3)' }}>
                  매물 {z.list_meta.listing_count}건
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
