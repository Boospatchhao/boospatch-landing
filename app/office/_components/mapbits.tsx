'use client';
/* ==========================================================================
   지도 위 조각 — 빠른 필터(기획서 3-3), 지금 지도에 N개 건물(8-4), 유동인구 레이어의 시간 카드·범례·격자 카드(12-13)
   ========================================================================== */
import { useEffect, useRef, useState } from 'react';
import { KINDS, PERIOD_OPTIONS, type Kind } from '../_lib/constants';
import { cloneFilter, type OfficeFilter } from '../_lib/filters';
import { KIND_LABEL, KIND_SHORT, UI } from '../_lib/labels.ui';
import { multipleOf, timesText, topPctOf, type DayType } from '../_lib/population';
import type { PopulationGrid } from '../_lib/types';
import { Icon } from './icons';

/* ── 빠른 필터: 종류 칩 4개(다중, 기본 모두 켜짐) + 거래 시기 칩. 필터 시트와 같은 조건을 쓴다 ── */
export function QuickFilter({ value, onChange, onToast }: { value: OfficeFilter; onChange: (f: OfficeFilter) => void; onToast: (t: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const on = (k: Kind) => !value.kinds.length || value.kinds.includes(k);
  const toggle = (k: Kind) => {
    const cur = KINDS.filter(on);
    const next = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
    if (!next.length) { onToast(UI.quick.lastKind); return; }
    onChange({ ...cloneFilter(value), kinds: next.length === KINDS.length ? [] : KINDS.filter((x) => next.includes(x)) });
  };
  const pick = (n: number | null) => { onChange({ ...cloneFilter(value), period: n }); setOpen(false); };
  useEffect(() => {
    if (!open) return;
    const f = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', f);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', f); document.removeEventListener('keydown', k); };
  }, [open]);
  const options: (number | null)[] = [...PERIOD_OPTIONS, null];
  return (
    <div className="o-quick" role="group" aria-label={UI.quick.kinds}>
      {KINDS.map((k) => (
        <button key={k} type="button" className={`o-qchip ${k}`} aria-pressed={on(k)} aria-label={KIND_LABEL[k]} onClick={() => toggle(k)}>
          <span><span className="d" aria-hidden="true" />{KIND_SHORT[k]}</span>
        </button>
      ))}
      <span className="o-qsep" aria-hidden="true" />
      <div ref={box} style={{ position: 'relative' }}>
        <button type="button" className={`o-qchip period${value.period != null ? ' on' : ''}`} aria-haspopup="listbox" aria-expanded={open}
          onClick={() => setOpen((v) => !v)}>
          <span>{UI.quick.periodChip(value.period)}<Icon name="chevron" size={14} /></span>
        </button>
        {open && (
          <div className="o-qmenu" role="listbox" aria-label={UI.quick.period}>
            {options.map((n) => (
              <div key={String(n)} role="option" tabIndex={0} aria-selected={value.period === n}
                onClick={() => pick(n)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(n); } }}>
                {UI.quick.periodOption(n)}{value.period === n && <Icon name="check" size={16} />}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** 지금 지도에 79개 건물 · 토지 숨김 */
export function CountPill({ total, filter }: { total: number; filter: OfficeFilter }) {
  const hidden = filter.kinds.length ? KINDS.filter((k) => !filter.kinds.includes(k)).map((k) => KIND_SHORT[k]).join(', ') : '';
  const c = UI.quick.count(total);
  return (
    <div className="o-count-pill" role="status" aria-live="polite">
      <span>{c[0]}<b className="o-b7 o-num">{c[1]}</b>{c[2]}{hidden && UI.quick.hidden(hidden)}</span>
    </div>
  );
}

/* ── 유동인구 레이어 ── */
export function PopLegend() {
  const P = UI.area.pop;
  return (
    <div className="o-pop-legend">
      <div className="o-xs o-b6" style={{ marginBottom: 6 }}>{P.legend}</div>
      <div className="o-pop-scale">
        {P.levels.map((t, i) => <span key={t}><i className={`o-lv${i}`} aria-hidden="true" /><b>{t}</b></span>)}
      </div>
    </div>
  );
}

export function PopTimeCard({ dt, hour, playing, onDt, onHour, onPlay }: {
  dt: DayType; hour: number; playing: boolean; onDt: (d: DayType) => void; onHour: (h: number) => void; onPlay: () => void;
}) {
  const P = UI.area.pop;
  const pct = (hour / 23) * 100;
  return (
    <div className="o-pop-time">
      <div className="o-row o-between" style={{ gap: 'var(--space-2)' }}>
        <span className="o-seg" role="group" aria-label={`${P.weekday} ${P.weekend}`}>
          <button type="button" aria-pressed={dt === 'wd'} onClick={() => onDt('wd')}>{P.weekday}</button>
          <button type="button" aria-pressed={dt === 'we'} onClick={() => onDt('we')}>{P.weekend}</button>
        </span>
        <span className="o-sm o-b7 o-num" aria-live="polite">{P.hour(hour)}</span>
        <button type="button" className="o-play" aria-label={playing ? P.pause : P.play} aria-pressed={playing} onClick={onPlay}>
          <Icon name={playing ? 'pause' : 'play'} size={18} />
        </button>
      </div>
      <div className="o-hour-track" style={{ marginTop: 'var(--space-2)' }}>
        <span className="bg" /><span className="fg" style={{ width: `${pct}%` }} />
        <input type="range" min={0} max={23} step={1} value={hour} aria-label={P.slider} aria-valuetext={P.hour(hour)}
          onChange={(e) => onHour(Number(e.target.value))} />
        <span className="th" style={{ left: `${pct}%` }} />
      </div>
      <div className="o-row o-between o-xs o-mf o-num"><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>24시</span></div>
    </div>
  );
}

/** 모바일: 바텀시트 접힘 영역이 고른 격자의 내용으로 바뀐다 */
export function CellSheet({ grid, cell, hour }: { grid: PopulationGrid; cell: string; hour: number }) {
  const c = grid.cells.find((x) => x.id === cell);
  if (!c) return null;
  const P = UI.area.pop;
  const v = c.pop[hour];
  const x = multipleOf(v, grid.seoul[hour]);
  const top = topPctOf(grid.seoulQ[hour], v);
  const month = grid.period ? `${Number(grid.period.split('~')[1]?.slice(4, 6))}월` : null;
  return (
    <div className="o-col" style={{ gap: 2, padding: '0 var(--space-4) var(--space-3)' }} role="status">
      <div className="o-row o-between"><span className="o-xs o-b6">{P.picked(UI.area.living.basisAt(grid.daytype, hour))}</span><span className="o-xs o-mf">{P.source(month)}</span></div>
      <div className="o-row" style={{ gap: 'var(--space-3)', alignItems: 'baseline' }}>
        <span className="o-xl o-b7 o-num">{Math.round(v).toLocaleString('ko-KR')}명</span>
        {x != null && <span className="o-sm">{P.times('')[0]}<b className="o-b7">{timesText(x)}배</b></span>}
      </div>
      <div className="o-xs o-mf">{[top != null ? P.top(UI.area.top(top)) : null, P.hint].filter(Boolean).join(' · ')}</div>
    </div>
  );
}
