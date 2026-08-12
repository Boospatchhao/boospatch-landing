'use client';

import { useCallback, useEffect, useState } from 'react';
import { analyzeListing } from '../_lib/api';
import {
  ANALYZER_FREE_QUOTA, ANALYZER_METRICS, BIZ_TYPE, BIZ_TYPE_SHORT, COPY,
} from '../_lib/constants';
import { eokBand, ppyShort } from '../_lib/format';
import { CloseIcon, ChevronDownMuted, ExternalIcon } from './icons';
import type { AnalyzeResult } from '../_lib/types';

const QUOTA_KEY = () => `redev.analyzer.used.${new Date().toISOString().slice(0, 7)}`;

function readUsed(): number {
  if (typeof window === 'undefined') return 0;
  return Math.max(0, Number(window.localStorage.getItem(QUOTA_KEY()) ?? '0') || 0);
}

interface Props {
  isMember: boolean;
  onClose: () => void;
  onOpenZone: (zoneId: string) => void;
  onAlert: (zoneId: string) => void;
}

const inputStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', height: 44, padding: '0 12px',
  border: '1px solid var(--border-1)', borderRadius: 8, fontSize: 15, color: 'var(--fg-1)', outline: 'none',
};
const primaryBtn: React.CSSProperties = {
  width: '100%', height: 44, marginTop: 20, border: 'none', borderRadius: 8,
  background: 'var(--color-primary-400)', color: '#ffffff', fontSize: 15, fontWeight: 700,
  cursor: 'pointer', fontFamily: 'var(--font-sans)',
};
const label = (mt: number): React.CSSProperties => ({ fontSize: 14, fontWeight: 700, marginTop: mt, marginBottom: 6 });

export default function ListingAnalyzer({ isMember, onClose, onOpenZone, onAlert }: Props) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [addr, setAddr] = useState('');
  const [price, setPrice] = useState('');
  const [link, setLink] = useState('');
  const [ho, setHo] = useState('201호');
  const [used, setUsed] = useState(0);
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [pending, setPending] = useState(false);
  const [exp, setExp] = useState<Record<number, boolean>>({});

  useEffect(() => { setUsed(readUsed()); }, []);

  const run = useCallback(async (target: 2 | 3) => {
    setPending(true);
    try {
      const res = await analyzeListing(
        { address: addr.trim(), asking_price_100m: Number(price) || 0, ho, outlink: link.trim() || undefined },
        { used: readUsed(), isMember },
      );
      setResult(res);
      setStep(target);
      if (target === 3 && !isMember) {
        const next = readUsed() + 1;
        window.localStorage.setItem(QUOTA_KEY(), String(next));
        setUsed(next);
      }
    } finally {
      setPending(false);
    }
  }, [addr, price, ho, link, isMember]);

  const left = Math.max(ANALYZER_FREE_QUOTA - used, 0);
  const exhausted = !isMember && left <= 0;
  const zone = result?.zone ?? null;

  const metricValue = (key: string): string => {
    const m = result?.metrics;
    if (!m) return '—';
    if (key === 'cho_tu') return eokBand(m.cho_tu);
    if (key === 'est_premium') return eokBand(m.est_premium);
    if (key === 'contribution_band') return eokBand(m.contribution_band);
    return eokBand(m.safety_margin);
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(26,30,35,0.4)', zIndex: 110,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 480, maxHeight: '84%', overflowY: 'auto', background: '#ffffff',
          borderRadius: 16, boxShadow: 'var(--shadow-modal)', padding: 24,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 20, fontWeight: 700 }}>매물 분석기</span>
          {!isMember && (
            <span className="num" style={{
              fontSize: 12, fontWeight: 700, color: 'var(--fg-3)', background: 'var(--color-gray-100)',
              borderRadius: 999, padding: '3px 9px',
            }}>{COPY.quotaLeft(left)}</span>
          )}
          <button
            type="button" onClick={onClose} aria-label="닫기" className="rv-hover-gray100"
            style={{
              marginLeft: 'auto', width: 28, height: 28, display: 'flex', alignItems: 'center',
              justifyContent: 'center', border: 'none', background: 'none', cursor: 'pointer', borderRadius: 6,
            }}
          ><CloseIcon /></button>
        </div>

        {/* ── 스텝 1: 물건 지정 ──────────────────────────────────────── */}
        {step === 1 && (
          <div>
            <div style={{ fontSize: 14, color: 'var(--fg-3)', marginTop: 4 }}>목록에 없는 매물도 주소와 호가만으로 분석합니다</div>
            <div style={label(20)}>주소</div>
            <input type="text" placeholder="지번 또는 도로명 주소 검색" value={addr}
              onChange={(e) => setAddr(e.target.value)} style={inputStyle} />
            <div style={label(14)}>호가</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="text" inputMode="decimal" placeholder="예: 6.5" value={price} className="num"
                onChange={(e) => setPrice(e.target.value)} style={{ ...inputStyle, flex: 1, width: undefined }} />
              <span style={{ fontSize: 15, color: 'var(--fg-2)' }}>억</span>
            </div>
            <div style={label(14)}>
              매물 링크 <span style={{ fontWeight: 500, color: 'var(--fg-4)' }}>(선택)</span>
            </div>
            <input type="text" placeholder="네이버부동산 등 원문 링크" value={link}
              onChange={(e) => setLink(e.target.value)} style={inputStyle} />
            <button type="button" onClick={() => run(2)} disabled={pending}
              className="rv-hover-primary-bg" style={primaryBtn}>{pending ? '확인 중…' : '다음'}</button>
          </div>
        )}

        {/* ── 스텝 2: 매칭 확인 ─────────────────────────────────────── */}
        {step === 2 && (
          <div>
            <div style={{ fontSize: 14, color: 'var(--fg-3)', marginTop: 4 }}>건축물대장 매칭 결과를 확인해 주세요</div>
            {result?.matched ? (
              <div>
                <div style={{ border: '1px solid var(--border-1)', borderRadius: 12, padding: 16, marginTop: 16 }}>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{result.matched.jibun}</div>
                  <div className="num" style={{ fontSize: 14, color: 'var(--fg-2)', marginTop: 6, lineHeight: 1.6 }}>
                    {result.matched.kind}
                    {result.matched.approval_year ? ` · ${result.matched.approval_year}년 사용승인` : ''}
                    {' '}· 전용 {result.matched.exclusive_py}평 ·{' '}
                    {result.matched.land_share_py !== null
                      ? `대지지분 ${result.matched.land_share_py}평 확인됨`
                      : COPY.landSharePending}
                  </div>
                  <div style={label(12)}>호수</div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {result.matched.ho_options.map((h) => {
                      const on = ho === h;
                      return (
                        <button
                          key={h} type="button"
                          onClick={() => { setHo(h); void run(2); }}
                          style={{
                            height: 32, padding: '0 12px', borderRadius: 8, fontSize: 14,
                            fontFamily: 'var(--font-sans)', cursor: 'pointer', transition: 'all 120ms',
                            background: on ? 'var(--color-gray-900)' : '#ffffff',
                            border: `1px solid ${on ? 'var(--color-gray-900)' : 'var(--color-gray-200)'}`,
                            color: on ? '#ffffff' : 'var(--color-gray-600)', fontWeight: on ? 700 : 500,
                          }}
                        >{h}</button>
                      );
                    })}
                  </div>
                </div>
                <button type="button" onClick={() => run(3)} disabled={pending}
                  className="rv-hover-primary-bg" style={{ ...primaryBtn, marginTop: 16 }}>
                  {pending ? '분석 중…' : '이 물건이 맞아요'}
                </button>
              </div>
            ) : (
              <div>
                <div style={{
                  fontSize: 14, color: 'var(--fg-3)', background: 'var(--color-gray-50)',
                  borderRadius: 8, padding: 14, marginTop: 16, lineHeight: 1.6,
                }}>{COPY.addrNotFound}</div>
                <button
                  type="button" onClick={() => setStep(1)} className="rv-hover-gray100"
                  style={{
                    width: '100%', height: 44, marginTop: 16, border: '1px solid var(--border-1)',
                    borderRadius: 8, background: '#ffffff', color: 'var(--fg-1)', fontSize: 15,
                    fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--font-sans)',
                  }}
                >주소 다시 입력</button>
              </div>
            )}
          </div>
        )}

        {/* ── 결과 ──────────────────────────────────────────────────── */}
        {step === 3 && result && (
          <div>
            <div className="num" style={{ fontSize: 14, color: 'var(--fg-2)', marginTop: 4 }}>
              {addr} {ho} · {result.matched?.kind ?? '—'} · 호가 {Number(price || 0).toFixed(1)}억
            </div>

            {zone ? (
              <div
                onClick={() => onOpenZone(zone.zone_id)} className="rv-hover-gray50"
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 14,
                  border: '1px solid var(--border-1)', borderRadius: 999, padding: '6px 12px 6px 6px', cursor: 'pointer',
                }}
              >
                <span style={{
                  fontSize: 12, fontWeight: 700, color: '#ffffff', background: BIZ_TYPE[zone.biz_type].color,
                  borderRadius: 999, padding: '3px 8px',
                }}>{BIZ_TYPE_SHORT[zone.biz_type]}</span>
                <span style={{ fontSize: 14, fontWeight: 700 }}>{zone.name}</span>
                <span style={{ fontSize: 13, color: 'var(--fg-3)' }}>
                  {zone.current_status}
                  {zone.boundary_kind === 'estimated' ? ` · ${COPY.estBoundary}` : ''}
                  {' '}· 구역 상세 보기 →
                </span>
              </div>
            ) : (
              <div style={{ marginTop: 14 }}>
                <div style={{
                  fontSize: 14, color: 'var(--fg-3)', background: 'var(--color-gray-50)',
                  borderRadius: 8, padding: 14, lineHeight: 1.6,
                }}>{COPY.noZoneMatch}</div>
                {result.nearby_zones.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {result.nearby_zones.map((z) => (
                      <button
                        key={z.zone_id} type="button" onClick={() => onOpenZone(z.zone_id)} className="rv-hover-gray50"
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 6, height: 28, padding: '0 10px',
                          borderRadius: 999, border: '1px solid var(--color-gray-200)', background: '#ffffff',
                          fontSize: 13, fontWeight: 500, color: 'var(--fg-1)',
                          fontFamily: 'var(--font-sans)', cursor: 'pointer',
                        }}
                      >
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: BIZ_TYPE[z.biz_type].color }} />
                        {z.name}
                        <span className="num" style={{ color: 'var(--fg-3)' }}>
                          전용평당 {ppyShort(z.exclusive_ppy_10k)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {zone?.boundary_kind === 'estimated' && (
              <div style={{
                fontSize: 13, color: 'var(--color-warning)', background: 'var(--tint-warning)',
                border: '1px solid #f0d9b8', borderRadius: 8, padding: '8px 10px',
                marginTop: 12, lineHeight: 1.5,
              }}>{COPY.estBoundaryWarn}</div>
            )}

            {result.matched?.land_share_basis === 'registry' && (
              <div style={{ fontSize: 12, color: 'var(--fg-4)', marginTop: 10, lineHeight: 1.5 }}>
                대지지분 {result.matched.land_share_py}평 · {COPY.landShareRegistryNote}
              </div>
            )}

            <div style={{ position: 'relative', marginTop: 16 }}>
              <div style={exhausted ? { filter: 'blur(6px)', userSelect: 'none', pointerEvents: 'none' } : undefined}>
                {ANALYZER_METRICS.map((m, i) => (
                  <div key={m.key} style={{ borderBottom: '1px solid var(--color-gray-100)' }}>
                    <div
                      onClick={() => setExp((o) => ({ ...o, [i]: !o[i] }))}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 2px', cursor: 'pointer' }}
                    >
                      <span style={{ fontSize: 14, color: 'var(--fg-2)' }}>{m.label}</span>
                      <span className="num" style={{ fontSize: 15, fontWeight: 700, marginLeft: 'auto' }}>
                        {metricValue(m.key)}
                      </span>
                      <ChevronDownMuted style={{
                        transform: exp[i] ? 'rotate(180deg)' : 'none', transition: 'transform 120ms', flexShrink: 0,
                      }} />
                    </div>
                    {exp[i] && (
                      <div style={{ fontSize: 13, color: 'var(--fg-3)', padding: '0 2px 12px', lineHeight: 1.5 }}>
                        {metricValue(m.key) === '—'
                          ? COPY.briefModeANote
                          : m.basis(result.basis_sample_count)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {exhausted && (
                <div style={{
                  position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center', gap: 10,
                }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--fg-1)' }}>{COPY.quotaExhausted}</span>
                  <button
                    type="button" className="rv-hover-primary-bg"
                    style={{
                      height: 38, padding: '0 18px', border: 'none', borderRadius: 8,
                      background: 'var(--color-primary-400)', color: '#ffffff', fontSize: 14,
                      fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--font-sans)',
                    }}
                  >멤버십 알아보기</button>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              {link.trim().length > 0 && (
                <a
                  href={link.trim()} target="_blank" rel="noopener noreferrer" className="rv-hover-gray100"
                  style={{
                    flex: 1, height: 44, border: '1px solid var(--border-1)', borderRadius: 8, background: '#ffffff',
                    color: 'var(--fg-2)', fontSize: 14, fontWeight: 700, cursor: 'pointer',
                    fontFamily: 'var(--font-sans)', display: 'flex', alignItems: 'center',
                    justifyContent: 'center', gap: 6,
                  }}
                >원문 매물 보러 가기<ExternalIcon stroke="currentColor" /></a>
              )}
              <button
                type="button" onClick={() => zone && onAlert(zone.zone_id)} disabled={!zone}
                className="rv-hover-primary-bg"
                style={{
                  flex: 1, height: 44, border: 'none', borderRadius: 8,
                  background: zone ? 'var(--color-primary-400)' : 'var(--color-gray-300)',
                  color: '#ffffff', fontSize: 14, fontWeight: 700,
                  cursor: zone ? 'pointer' : 'not-allowed', fontFamily: 'var(--font-sans)',
                }}
              >이 구역 실거래 알림 받기</button>
            </div>

            <p style={{ fontSize: 13, color: 'var(--fg-4)', lineHeight: 1.55, marginTop: 12 }}>
              {COPY.analyzerDisclaimer}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
