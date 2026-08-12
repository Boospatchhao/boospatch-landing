'use client';

import { useMemo, useState } from 'react';
import { COPY, LISTING_KINDS, LISTING_SORTS } from '../_lib/constants';
import { FF_REDEV_LISTINGS } from '../_lib/flags';
import { eok, hoursSince, listingInfo, ppyShort } from '../_lib/format';
import { ExternalIcon, LockIcon } from './icons';
import type { ZoneListing } from '../_lib/types';

interface Props {
  items: ZoneListing[];
  collectedAt: string | null;
  loading: boolean;
  isMember: boolean;
  onOpenAnalyzer: () => void;
  onOpenBrief: () => void;
  onAlert: () => void;
}

type SortKey = (typeof LISTING_SORTS)[number]['k'];

export default function ListingsTab({
  items, collectedAt, loading, isMember, onOpenAnalyzer, onOpenBrief, onAlert,
}: Props) {
  const [kind, setKind] = useState<string>('전체');
  const [sort, setSort] = useState<SortKey>('price');
  const [notice, setNotice] = useState(false);

  const filtered = useMemo(() => {
    const list = items.filter((l) => kind === '전체' || l.kind === kind);
    return [...list].sort((a, b) => {
      if (sort === 'invest') return (a.locked_metrics.cho_tu ?? 0) - (b.locked_metrics.cho_tu ?? 0);
      if (sort === 'estP') return (a.locked_metrics.est_premium ?? 0) - (b.locked_metrics.est_premium ?? 0);
      if (sort === 'share') return (b.locked_metrics.land_share_py ?? 0) - (a.locked_metrics.land_share_py ?? 0);
      return a.price_100m - b.price_100m;
    });
  }, [items, kind, sort]);

  const staleHours = collectedAt ? hoursSince(collectedAt) : 0;
  const metricValStyle: React.CSSProperties = isMember
    ? { fontSize: 15, fontWeight: 700, marginTop: 3 }
    : { fontSize: 15, fontWeight: 700, marginTop: 3, filter: 'blur(5px)', userSelect: 'none' };

  const header = (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 10 }}>
      <span style={{ fontSize: 15, fontWeight: 700 }}>
        매물 <span className="num">{FF_REDEV_LISTINGS ? filtered.length : 0}</span>건
      </span>
      <span style={{ fontSize: 12, color: 'var(--fg-4)', marginLeft: 'auto' }}>출처: 네이버부동산</span>
    </div>
  );

  /* ── 플래그 off: 뱃지만, 수집 API 호출 없음 ────────────────────────── */
  if (!FF_REDEV_LISTINGS) {
    return (
      <div style={{ padding: '16px 24px 24px' }}>
        {header}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8, padding: 14,
          background: 'var(--color-gray-50)', borderRadius: 8,
        }}>
          <span style={{
            fontSize: 13, fontWeight: 700, color: 'var(--fg-3)', background: 'var(--color-gray-100)',
            borderRadius: 4, padding: '2px 6px', flexShrink: 0,
          }}>출시 예정</span>
          <span style={{ fontSize: 15, color: 'var(--fg-3)' }}>매물 분석</span>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: '16px 24px 24px' }}>
      {header}

      {/* 분석기 진입 */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
        padding: '12px 14px', border: '1px solid var(--border-1)', borderRadius: 12, marginBottom: 10,
      }}>
        <span style={{ fontSize: 14, color: 'var(--fg-2)', lineHeight: 1.4 }}>
          보고 있는 매물이 있나요?<br />사업성을 분석해 드립니다
        </span>
        <button
          type="button" onClick={onOpenAnalyzer} className="rv-hover-gray800"
          style={{
            height: 34, padding: '0 14px', border: 'none', borderRadius: 8, background: 'var(--color-gray-900)',
            color: '#ffffff', fontSize: 14, fontWeight: 700, cursor: 'pointer',
            fontFamily: 'var(--font-sans)', flexShrink: 0,
          }}
        >매물 분석하기</button>
      </div>

      {loading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {[1, 2].map((k) => <div key={k} className="rv-skel" style={{ height: 132, borderRadius: 12 }} />)}
        </div>
      )}

      {!loading && items.length > 0 && (
        <div>
          {staleHours > 0 && (
            <div className="num" style={{
              fontSize: 13, color: 'var(--fg-3)', background: 'var(--color-gray-50)',
              borderRadius: 6, padding: '6px 10px', marginBottom: 10,
            }}>{COPY.listingStale(staleHours)}</div>
          )}

          {/* 유형 칩 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            {LISTING_KINDS.map((k) => {
              const active = kind === k;
              return (
                <button
                  key={k} type="button" onClick={() => setKind(k)}
                  style={{
                    height: 28, padding: '0 11px', borderRadius: 999, fontSize: 13,
                    fontFamily: 'var(--font-sans)', cursor: 'pointer', letterSpacing: '-0.01em',
                    transition: 'all 120ms',
                    background: active ? 'var(--color-gray-900)' : '#ffffff',
                    border: `1px solid ${active ? 'var(--color-gray-900)' : 'var(--color-gray-200)'}`,
                    color: active ? '#ffffff' : 'var(--color-gray-600)', fontWeight: active ? 700 : 500,
                  }}
                >{k}</button>
              );
            })}
          </div>

          {/* 정렬 — 잠금 정렬은 클릭 시 멤버십 안내 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10, flexWrap: 'wrap' }}>
            {LISTING_SORTS.map((o) => {
              const locked = o.lock && !isMember;
              return (
                <button
                  key={o.k} type="button"
                  onClick={() => {
                    if (locked) { setNotice(true); window.setTimeout(() => setNotice(false), 2400); }
                    else { setSort(o.k); setNotice(false); }
                  }}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4, border: 'none', background: 'none',
                    padding: 0, fontSize: 14, fontFamily: 'var(--font-sans)', cursor: 'pointer',
                    color: sort === o.k ? 'var(--color-gray-900)' : 'var(--color-gray-400)',
                    fontWeight: sort === o.k ? 700 : 500,
                  }}
                >
                  {o.label}
                  {locked && <LockIcon size={10} strokeWidth={2.5} />}
                </button>
              );
            })}
          </div>

          {notice && (
            <div style={{
              fontSize: 13, color: 'var(--fg-3)', background: 'var(--color-gray-50)',
              borderRadius: 6, padding: '7px 10px', marginBottom: 10,
            }}>{COPY.listingSortLocked}</div>
          )}

          {/* 카드 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filtered.map((l) => (
              <div key={l.listing_id} style={{ border: '1px solid var(--border-1)', borderRadius: 12, overflow: 'hidden' }}>
                <div style={{ padding: '14px 14px 12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{
                      fontSize: 13, fontWeight: 700, color: 'var(--fg-2)', background: 'var(--color-gray-100)',
                      borderRadius: 4, padding: '2px 6px', flexShrink: 0,
                    }}>{l.kind}</span>
                    <span className="num" style={{ fontSize: 20, fontWeight: 700 }}>{eok(l.price_100m)}</span>
                    {/* 아웃링크가 카드의 유일한 외부 액션 */}
                    <a
                      href={l.outlink} target="_blank" rel="noopener noreferrer"
                      title="네이버부동산에서 보기" className="rv-hover-gray100"
                      style={{
                        marginLeft: 'auto', width: 28, height: 28, display: 'flex', alignItems: 'center',
                        justifyContent: 'center', border: '1px solid var(--border-1)', borderRadius: 6,
                        background: '#ffffff', cursor: 'pointer', flexShrink: 0,
                      }}
                    ><ExternalIcon /></a>
                  </div>
                  <div className="num" style={{ fontSize: 14, color: 'var(--fg-3)', marginTop: 5 }}>
                    {listingInfo(l.exclusive_py, l.floor, l.approval_year, l.jibun_masked, l.locked_metrics.land_share_py)}
                  </div>
                </div>
                <div style={{ background: 'var(--color-gray-50)', padding: '10px 14px 12px' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fg-3)', letterSpacing: '0.02em', marginBottom: 8 }}>
                    부스패치 분석
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.4fr', gap: 8 }}>
                    {([
                      ['초투', eok(l.locked_metrics.cho_tu)],
                      ['추정P', eok(l.locked_metrics.est_premium)],
                      ['대지지분', l.locked_metrics.land_share_py !== null
                        ? `${l.locked_metrics.land_share_py}평 · 평당 ${ppyShort(l.locked_metrics.land_ppy_10k)}`
                        : '—'],
                    ] as [string, string][]).map(([k, v]) => (
                      <div key={k}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, color: 'var(--fg-3)' }}>
                          {k}{!isMember && <LockIcon size={10} strokeWidth={2.5} />}
                        </div>
                        <div className="num" style={metricValStyle}>{v}</div>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button" onClick={onOpenBrief} className="rv-hover-primary"
                    style={{
                      border: 'none', background: 'none', padding: '8px 0 0', fontSize: 13, fontWeight: 700,
                      color: 'var(--color-primary-400)', cursor: 'pointer', fontFamily: 'var(--font-sans)',
                    }}
                  >이 구역 사업성 브리핑 →</button>
                </div>
              </div>
            ))}
          </div>

          <p style={{ fontSize: 13, color: 'var(--fg-4)', lineHeight: 1.55, marginTop: 10 }}>{COPY.listingDisclaimer}</p>
        </div>
      )}

      {!loading && items.length === 0 && (
        <div style={{ padding: '10px 0 4px' }}>
          <div style={{ fontSize: 14, color: 'var(--fg-3)', lineHeight: 1.6 }}>{COPY.noListings}</div>
          <button
            type="button" onClick={onAlert} className="rv-hover-gray100"
            style={{
              height: 34, padding: '0 14px', marginTop: 10, border: '1px solid var(--border-1)',
              borderRadius: 8, background: '#ffffff', color: 'var(--fg-1)', fontSize: 14,
              fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--font-sans)',
            }}
          >매물 알림 받기</button>
        </div>
      )}
    </div>
  );
}
