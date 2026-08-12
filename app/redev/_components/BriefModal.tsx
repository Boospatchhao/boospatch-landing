'use client';

import { useState } from 'react';
import { COPY } from '../_lib/constants';
import { eok, eokBand, ppyShort } from '../_lib/format';
import { CloseIcon, ChevronDownMuted, LockIcon } from './icons';
import { bandWidthPct, scenarioBands, Disclaimer, ValuationNote } from './BizBrief';
import type { Zone, ZoneBrief } from '../_lib/types';

interface Props {
  zone: Zone;
  brief: ZoneBrief;
  onClose: () => void;
}

const GRID = '80px 1fr 1fr';

export default function BriefModal({ zone, brief, onClose }: Props) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const locked = brief.locked;
  const bands = scenarioBands(brief);

  /* 산출 근거 — 각 행 접기에 COPY.aiBasis(n) */
  const m = brief.valuation_meta;
  const basisRows = [
    { label: '인근 신축 84 실거래', value: eok(brief.basis.end_value_84),
      basis: m ? COPY.basisEndValue(m.assumptions, m.sample.end_value) : COPY.valuationInsufficient },
    { label: '구역 최근 실거래 대지평당', value: ppyShort(brief.basis.recent_land_ppy),
      basis: COPY.basisLandPpy(m?.sample.trades ?? 0) },
    { label: '추정 감정평가 밴드', value: eokBand(brief.basis.appraisal_band),
      basis: COPY.basisAppraisal(brief.basis.sample_count) },
  ];

  const scenarios = (brief.scenarios ?? []).map((s) => ({
    rate: `${s.ratio}%`, contrib: eok(s.contribution_84), margin: eok(s.safety_margin),
  }));

  const cellStyle = { filter: locked ? 'blur(5px)' : undefined, userSelect: locked ? ('none' as const) : undefined };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(26,30,35,0.4)', zIndex: 100,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 560, maxHeight: '84%', overflowY: 'auto', background: '#ffffff',
          borderRadius: 16, boxShadow: 'var(--shadow-modal)', padding: 24,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 20, fontWeight: 700, flex: 1 }}>사업성 브리핑 · {zone.name}</span>
          <button
            type="button" onClick={onClose} aria-label="닫기" className="rv-hover-gray100"
            style={{
              width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center',
              border: 'none', background: 'none', cursor: 'pointer', borderRadius: 6,
            }}
          ><CloseIcon /></button>
        </div>
        <div style={{ fontSize: 14, color: 'var(--fg-3)', marginTop: 4 }}>공공데이터 기반 추정 · 비례율 가정별 산출</div>

        <div style={{ fontSize: 15, fontWeight: 700, marginTop: 20, marginBottom: 8 }}>산출 근거</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {basisRows.map((r, i) => (
            <div key={r.label} style={{ border: '1px solid var(--border-1)', borderRadius: 8 }}>
              <div
                onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  gap: 8, padding: '10px 14px', cursor: 'pointer',
                }}
              >
                <span style={{ fontSize: 15, color: 'var(--fg-2)' }}>{r.label}</span>
                <span className="num" style={{ fontSize: 15, fontWeight: 700, marginLeft: 'auto' }}>{r.value}</span>
                <ChevronDownMuted style={{ transform: open[i] ? 'rotate(180deg)' : 'none', transition: 'transform 120ms', flexShrink: 0 }} />
              </div>
              {open[i] && (
                <div style={{ fontSize: 13, color: 'var(--fg-3)', padding: '0 14px 12px', lineHeight: 1.5 }}>
                  {r.basis}
                </div>
              )}
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 20, marginBottom: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>비례율 가정별 추정</span>
          {locked && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 700, color: 'var(--fg-3)' }}>
              <LockIcon />멤버십
            </span>
          )}
        </div>
        <div style={{
          display: 'grid', gridTemplateColumns: GRID, gap: 8, padding: '6px 0',
          borderBottom: '1px solid var(--border-1)', fontSize: 13, color: 'var(--fg-3)',
        }}>
          <span>비례율 가정</span>
          <span style={{ textAlign: 'right' }}>추정 분담금(84)</span>
          <span style={{ textAlign: 'right' }}>추정 안전마진</span>
        </div>
        {scenarios.length === 0 && (
          <div style={{ padding: '14px 0 4px', fontSize: 14, color: 'var(--fg-3)', lineHeight: 1.6 }}>
            {COPY.valuationInsufficient}
          </div>
        )}
        {scenarios.map((r) => (
          <div key={r.rate} style={{
            display: 'grid', gridTemplateColumns: GRID, gap: 8, padding: '10px 0',
            borderBottom: '1px solid var(--color-gray-100)', alignItems: 'center',
          }}>
            <span className="num" style={{ fontSize: 15, fontWeight: 700 }}>{r.rate}</span>
            <span className="num" style={{ fontSize: 15, textAlign: 'right', ...cellStyle }}>{r.contrib}</span>
            <span className="num" style={{ fontSize: 15, textAlign: 'right', ...cellStyle }}>{r.margin}</span>
          </div>
        ))}

        {scenarios.length > 0 && (
          <>
            <div style={{ fontSize: 13, color: 'var(--fg-4)', marginTop: 8 }}>{COPY.briefBandNote}</div>
            <div style={{ fontSize: 13, color: 'var(--fg-4)', marginTop: 4 }}>
              {COPY.briefConfidence(bandWidthPct(brief.basis.appraisal_band))}
              {bands ? ` · 추정 분담금 ${eokBand(bands.contribution)}` : ''}
            </div>
          </>
        )}
        <ValuationNote brief={brief} />
        {brief.valuation_meta && (
          <div style={{ fontSize: 12, color: 'var(--fg-4)', marginTop: 4, lineHeight: 1.5 }}>
            {COPY.valuationAssumption(brief.valuation_meta.assumptions)}
          </div>
        )}

        <Disclaimer marginTop={16} />
        <button
          type="button" onClick={onClose} className="rv-hover-gray800"
          style={{
            width: '100%', height: 42, marginTop: 16, border: 'none', borderRadius: 8,
            background: 'var(--color-gray-900)', color: '#ffffff', fontSize: 16, fontWeight: 700,
            cursor: 'pointer', fontFamily: 'var(--font-sans)',
          }}
        >확인</button>
      </div>
    </div>
  );
}
