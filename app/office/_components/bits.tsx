'use client';
/* 작은 공통 컴포넌트 — Chip, StatTriple, EvidenceBadge, RangeSlider, Thumb, SourceLine, Skeleton */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { Kind } from '../_lib/constants';
import { KIND_LABEL, KIND_SHORT, UI } from '../_lib/labels.ui';
import type { RentBasis } from '../_lib/types';
import { Icon } from './icons';

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="o-chip" aria-pressed={on} onClick={onClick}><span>{children}</span></button>
  );
}

export interface Stat { label: ReactNode; value: string | null; none?: string; sub?: ReactNode; small?: boolean; badge?: ReactNode }
/** 요약 숫자 3개 영역 (상세 요약, 이 지역 요약, 수익률 결과) */
export function StatTriple({ items, size = 'lg' }: { items: Stat[]; size?: 'lg' | 'xl' }) {
  return (
    <div className={`o-triple${size === 'xl' ? ' xl' : ''}`}>
      {items.map((s, i) => (
        <div key={i}>
          <div className="lab">{s.label}</div>
          {/* small: 이 건물·지역의 값이 아니라 넓은 범위 통계로 채운 값. 큰 숫자 대신 보조 글자 크기 + 근거 배지 */}
          <div className={`val${s.value == null ? ' none' : s.small ? ' sm' : ''}`}>{s.value ?? s.none}</div>
          {s.badge != null && <div>{s.badge}</div>}
          {s.sub != null && <div className="sub">{s.sub}</div>}
        </div>
      ))}
    </div>
  );
}

/** 근거 배지 4종. 조사일이 6개월을 넘으면 '6개월 지남' 으로 바꿔 보여준다 */
export function EvidenceBadge({ basis, stale = false }: { basis: RentBasis; stale?: boolean }) {
  return <span className={`o-badge ${stale ? 'stale' : basis}`}>{stale ? UI.basis.stale : UI.basis[basis]}</span>;
}

export function KindDot({ kind }: { kind: Kind }) {
  return <span aria-hidden="true" className={`o-dot ${kind}`} />;
}
/** 범례 (기획서 8-4). 기본은 건물 종류 4가지. 금융 지점 레이어를 켜면 은행, 증권사, 저축은행, 상호금융(누르면 켜고 끄기, 13-5)과 지하철역 */
export function TypeLegend({ finance = false, noDeal = false, hidden = [], onToggle }: { finance?: boolean; noDeal?: boolean; hidden?: string[]; onToggle?: (k: string) => void }) {
  if (finance) {
    const F = UI.area.finance;
    return (
      <div className="o-legend" role="group" aria-label={F.layerKinds}>
        {(['bank', 'securities', 'savings', 'coop'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={!hidden.includes(k)} onClick={() => onToggle?.(k)}>
            <span aria-hidden="true" className={`o-dot ${k}`} />{F.kinds[k]}
          </button>
        ))}
        <span><span aria-hidden="true" className="o-dot station" />{F.legendStation}</span>
      </div>
    );
  }
  return (
    <div className="o-legend">
      {(Object.keys(KIND_LABEL) as Kind[]).map((k) => <span key={k}><KindDot kind={k} />{KIND_LABEL[k]}</span>)}
      {noDeal && <span className="o-legend-nd"><span aria-hidden="true" className="o-pin-s nd nls"><span className="k">{KIND_SHORT.nls}</span></span>{UI.quick.legendNoDeal}</span>}
    </div>
  );
}

/** 건물 사진 자리: 관리자가 올린 대표 사진 → 없으면 정적 지도(건물 위치, 종류 색 마커) → 지도도 못 불러오면 건물 아이콘.
    정적 지도는 그림일 뿐이라 누르면 부모(목록 행)의 동작을 따른다. 화면에 보일 때만 불러온다 */
export function Thumb({ url, size = 20, className = '', caption, map }: {
  url: string | null; size?: number; className?: string; caption?: string;
  map?: { lat: number; lng: number; kind: Kind } | null;
}) {
  const [failed, setFailed] = useState(false);
  // 지도 그림은 행이 화면 가까이(200px) 왔을 때만 받는다. 브라우저의 loading="lazy" 는 훨씬 멀리서부터 받아서
  // 목록 20행의 그림이 한꺼번에 나가고, 그 뒤에 선 건물 수·핀 조회가 1초 가까이 밀렸다 (2026-12-09 실측)
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || url || !map || !box.current) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(box.current);
    return () => io.disconnect();
  }, [near, url, map]);
  const src = url ?? (map && !failed && near ? `/api/office/static-map?lat=${map.lat.toFixed(5)}&lng=${map.lng.toFixed(5)}&kind=${map.kind}&s=128` : null);   // 두 배로 받아 줄여 보인다 (지도 로고가 작아진다)
  return (
    <div ref={box} role="img" aria-label={url ? UI.list.photoAlt : map && !failed ? UI.list.mapAlt : UI.list.photoAlt} className={`o-thumb ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" loading="lazy" decoding="async" fetchPriority="low" onError={() => setFailed(true)} />
        : <><Icon name="building" size={size} />{caption && <span className="o-xs">{caption}</span>}</>}
    </div>
  );
}

export const SourceLine = ({ children }: { children: ReactNode }) => (
  <p className="o-xs o-mf" style={{ marginTop: 'var(--space-4)' }}>{children}</p>
);

export const Skel = ({ w = '100%', h }: { w?: number | string; h: number }) => <div className="o-skel" style={{ width: w, height: h }} />;

/** 불러오지 못했을 때 */
export function ErrorLine({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="o-empty">
      <p className="o-sm">{UI.error.text}</p>
      <button type="button" className="o-link" onClick={onRetry}>{UI.error.retry}</button>
    </div>
  );
}

interface RangeProps {
  min: number; max: number; step: number;
  value: number[];                       // [v] 또는 [lo, hi]
  labels: string[];                      // 손잡이마다 aria-label
  text: (v: number) => string;           // aria-valuetext
  onChange: (v: number[]) => void;
  onCommit?: (v: number[]) => void;
}
/** 범위 슬라이더. 손잡이는 role=slider 버튼이라 키보드(←→, Home, End)로도 움직인다 */
export function RangeSlider({ min, max, step, value, labels, text, onChange, onCommit }: RangeProps) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const pctOf = (v: number) => ((v - min) / (max - min)) * 100;
  const snap = useCallback((v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step)), [min, max, step]);
  const setAt = useCallback((i: number, v: number): number[] => {
    const next = [...value];
    next[i] = snap(v);
    if (next.length === 2) {
      if (i === 0 && next[0] > next[1]) next[0] = next[1];
      if (i === 1 && next[1] < next[0]) next[1] = next[0];
    }
    return next;
  }, [value, snap]);

  const fromPointer = (e: PointerEvent) => {
    const r = track.current!.getBoundingClientRect();
    return min + ((e.clientX - r.left) / r.width) * (max - min);
  };
  const onDown = (i: number) => (e: PointerEvent<HTMLButtonElement>) => { drag.current = i; e.currentTarget.setPointerCapture(e.pointerId); };
  const onMove = (e: PointerEvent<HTMLButtonElement>) => { if (drag.current != null) onChange(setAt(drag.current, fromPointer(e))); };
  const onUp = (e: PointerEvent<HTMLButtonElement>) => {
    if (drag.current == null) return;
    const v = setAt(drag.current, fromPointer(e));
    drag.current = null;
    onChange(v);
    onCommit?.(v);
  };
  const onKey = (i: number) => (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step
      : e.key === 'PageUp' ? step * 5 : e.key === 'PageDown' ? -step * 5 : 0;
    let v: number[] | null = null;
    if (d) v = setAt(i, value[i] + d);
    else if (e.key === 'Home') v = setAt(i, min);
    else if (e.key === 'End') v = setAt(i, max);
    if (!v) return;
    e.preventDefault();
    onChange(v);
    onCommit?.(v);
  };
  const lo = value.length === 2 ? value[0] : min, hi = value.length === 2 ? value[1] : value[0];
  return (
    <div className="o-range" ref={track}>
      <div className="track" />
      <div className="fill" style={{ left: `${pctOf(lo)}%`, width: `${pctOf(hi) - pctOf(lo)}%` }} />
      {value.map((v, i) => (
        <button key={i} type="button" role="slider" className="thumb" style={{ left: `${pctOf(v)}%` }}
          aria-label={labels[i]} aria-valuemin={min} aria-valuemax={max} aria-valuenow={v} aria-valuetext={text(v)}
          onPointerDown={onDown(i)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; }} onKeyDown={onKey(i)}>
          <span />
        </button>
      ))}
    </div>
  );
}
