'use client';

import type { CSSProperties, ReactNode } from 'react';
import { COPY } from '../_lib/constants';
import { eok, eokBand } from '../_lib/format';
import { LockIcon } from './icons';
import type { ZoneBrief } from '../_lib/types';

/* ── 시안 행 프리미티브 ─────────────────────────────────────────────── */
export function OpenRow({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  const base: CSSProperties = {
    display: 'flex', alignItems: note ? 'flex-start' : 'center', justifyContent: 'space-between',
    gap: note ? 12 : undefined, padding: '11px 14px',
    border: '1px solid var(--border-1)', borderRadius: 8,
  };
  return (
    <div style={base}>
      <span style={{ fontSize: 15, color: 'var(--fg-2)', flexShrink: note ? 0 : undefined }}>{label}</span>
      {note ? (
        <span style={{ textAlign: 'right' }}>
          <span className="num" style={{ display: 'block', fontSize: 15, fontWeight: 700 }}>{value}</span>
          <span className="num" style={{ display: 'block', fontSize: 13, color: 'var(--fg-3)', marginTop: 2 }}>{note}</span>
        </span>
      ) : (
        <span className="num" style={{ fontSize: 15, fontWeight: 700 }}>{value}</span>
      )}
    </div>
  );
}

/** 잠금 행 — 지표명은 항상 노출, 값만 감춘다 */
export function LockedRow({ label }: { label: string }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '11px 14px', background: 'var(--color-gray-50)', borderRadius: 8,
    }}>
      <span style={{ fontSize: 15, color: 'var(--fg-3)' }}>{label}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 700, color: 'var(--fg-3)' }}>
        <LockIcon />멤버십
      </span>
    </div>
  );
}

/** 추정 표기 — 기준월·표본 수. 금액이 화면에 있는 곳마다 붙인다 */
export function ValuationNote({ brief }: { brief: ZoneBrief }) {
  const m = brief.valuation_meta;
  if (!m?.as_of) return null;
  const n = m.sample.end_value + m.sample.appraisal;
  return (
    <div style={{ fontSize: 12, color: 'var(--fg-4)', marginTop: 8, lineHeight: 1.5 }}>
      {COPY.valuationBasis(m.as_of)} · {COPY.valuationSample(n)}
    </div>
  );
}

export function Disclaimer({ text = COPY.briefDisclaimer, marginTop = 10 }: { text?: string; marginTop?: number }) {
  return <p style={{ fontSize: 13, color: 'var(--fg-4)', lineHeight: 1.55, marginTop }}>{text}</p>;
}

/* ── 모드별 파생값 ──────────────────────────────────────────────────── */
export function scenarioBands(brief: ZoneBrief) {
  const s = brief.scenarios ?? [];
  if (!s.length) return null;
  const contrib = s.map((x) => x.contribution_84);
  const margin = s.map((x) => x.safety_margin);
  return {
    contribution: [Math.min(...contrib), Math.max(...contrib)] as [number, number],
    margin: [Math.min(...margin), Math.max(...margin)] as [number, number],
  };
}

/** 감정 밴드 폭 ±n% */
export function bandWidthPct(band: [number, number] | null): number {
  if (!band || band[0] + band[1] === 0) return 0;
  return Math.round(((band[1] - band[0]) / (band[0] + band[1])) * 100);
}

function feasValue(v: number | null, kind: 'ratio' | 'pct' | 'percentile' | 'gap'): string {
  if (v === null) return kind === 'ratio' ? '산정 전 (공급계획 미확정)' : '표본 부족';
  if (kind === 'ratio') return `소유자 1인당 ${v}세대`;
  if (kind === 'pct') return `${v}%`;
  if (kind === 'percentile') return `동일 단계 상위 ${v}%`;
  return `${v}%`;
}

/* ── 본문 ───────────────────────────────────────────────────────────── */
interface Props {
  brief: ZoneBrief | null;
  loading: boolean;
  onOpenModal: () => void;
}

export default function BizBrief({ brief, loading, onOpenModal }: Props) {
  const wrap = (children: ReactNode) => (
    <div style={{ padding: '16px 24px 18px', borderBottom: '1px solid var(--color-gray-100)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 15, fontWeight: 700 }}>사업성 브리핑</span>
        <span style={{ fontSize: 13, color: 'var(--fg-4)' }}>공공데이터 기반 추정</span>
      </div>
      {children}
    </div>
  );

  if (loading || !brief) {
    return wrap(
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {[1, 2, 3, 4].map((k) => <div key={k} className="rv-skel" style={{ height: 42, borderRadius: 8 }} />)}
      </div>,
    );
  }

  const locked = brief.locked;
  const bands = scenarioBands(brief);

  const cta = (label: string) => (
    <button
      type="button" onClick={onOpenModal} className="rv-hover-primary-bg"
      style={{
        width: '100%', height: 42, marginTop: 12, border: 'none', borderRadius: 8,
        background: 'var(--color-primary-400)', color: '#ffffff', fontSize: 16, fontWeight: 700,
        cursor: 'pointer', fontFamily: 'var(--font-sans)', transition: 'background 120ms',
      }}
    >{label}</button>
  );

  /* ── 모드 A: 성립성 (분담금·수익 표현 없음) ─────────────────────────── */
  if (brief.mode === 'A') {
    const f = brief.feasibility;
    return wrap(
      <>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <OpenRow label="일반분양 잠재력" value={feasValue(f?.sale_potential_ratio ?? null, 'ratio')} />
          <OpenRow label="신축빌라 비율(5년 내)" value={feasValue(f?.new_villa_ratio ?? null, 'pct')} />
          {locked
            ? <><LockedRow label="대지평당가 위치" /><LockedRow label="확정구역 대비 갭" /></>
            : <>
                <OpenRow label="대지평당가 위치" value={feasValue(f?.ppy_percentile ?? null, 'percentile')} />
                <OpenRow label="확정구역 대비 갭" value={feasValue(f?.nearby_confirmed_gap_pct ?? null, 'gap')} />
              </>}
        </div>
        <p style={{ fontSize: 13, color: 'var(--fg-4)', lineHeight: 1.55, marginTop: 10 }}>{COPY.briefModeANote}</p>
        <ValuationNote brief={brief} />
        <Disclaimer />
      </>,
    );
  }

  /* ── 모드 B: 시나리오 ───────────────────────────────────────────────── */
  if (brief.mode === 'B') {
    return wrap(
      <>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <OpenRow label="인근 신축 84 실거래" value={eok(brief.basis.end_value_84)} />
          {locked ? (
            <>
              <LockedRow label="추정 감정평가 밴드" />
              <LockedRow label="추정 분담금 밴드" />
              <LockedRow label="안전마진" />
            </>
          ) : (
            <>
              <OpenRow label="추정 감정평가 밴드" value={eokBand(brief.basis.appraisal_band)} />
              <OpenRow
                label="추정 분담금 밴드"
                value={bands ? `84 기준 ${eokBand(bands.contribution)}` : '—'}
                note="(비례율 95%/100%/105% 가정)"
              />
              <OpenRow label="안전마진" value={bands ? eokBand(bands.margin) : '—'} />
            </>
          )}
        </div>
        <ValuationNote brief={brief} />
        {cta('사업성 브리핑 전체 보기')}
        <Disclaimer />
      </>,
    );
  }

  /* ── 모드 C: 관리처분 기준 (값은 추정) ────────────────────────────────── */
  const c = brief.confirmed!;
  return wrap(
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <OpenRow label="추정 분담금 (84 기준)" value={eok(c.contribution_84)} />
        {locked ? <LockedRow label="추정 안전마진" /> : <OpenRow label="추정 안전마진" value={eok(c.safety_margin)} />}
      </div>
      <ValuationNote brief={brief} />
      {cta('사업성 브리핑 전체 보기')}
      <Disclaimer />
    </>,
  );
}
