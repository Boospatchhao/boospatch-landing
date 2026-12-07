'use client';
/* ==========================================================================
   지도 위 조각 — 빠른 필터(기획서 3-3), 지금 지도에 N개 건물(8-4), 유동인구 레이어의 시간 카드·범례·격자 카드(12-13)
   ========================================================================== */
import { useEffect, useRef, useState } from 'react';
import { KINDS, PERIOD_OPTIONS, type Kind } from '../_lib/constants';
import { cloneFilter, type OfficeFilter } from '../_lib/filters';
import { KIND_LABEL, UI } from '../_lib/labels.ui';
import { multipleOf, timesText, topPctOf, type DayType } from '../_lib/population';
import type { PopulationGrid, PopulationTrades, TradeLiving } from '../_lib/types';
import type { PopSel } from './OfficeMap';
import { AREA_RULES } from '../_lib/constants';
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
        <button key={k} type="button" className={`o-qchip ${k}`} aria-pressed={on(k)} onClick={() => toggle(k)}>
          <span><span className="d" aria-hidden="true" />{KIND_LABEL[k]}</span>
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
  const hidden = filter.kinds.length ? KINDS.filter((k) => !filter.kinds.includes(k)).map((k) => KIND_LABEL[k]).join(', ') : '';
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

/** 유동인구 선택 카드 (캔버스 C-21): 상권 또는 격자. 데스크톱은 지도 오른쪽 위, 모바일은 바텀시트 접힘 영역 */
export function PopSelectCard({ sel, trades, grid, dt, hour, sheet, onClose, onOnly }: {
  sel: PopSel; trades: PopulationTrades | null; grid: PopulationGrid | null; dt: DayType; hour: number; sheet: boolean;
  onClose: () => void; onOnly: (code: string, name: string) => void;
}) {
  const P = UI.area.pop;
  const basis = UI.area.living.basisAt(dt, hour);
  const fmt = (v: number) => Math.round(v).toLocaleString('ko-KR');
  let title = '', mult: number | null = null, perHa: number | null = null, seoulHa: number | null = null, top: number | null = null;
  let peakH: number | null = null, ratio: number | null = null, trade: TradeLiving | null = null;
  if (sel.kind === 'trade') {
    trade = trades?.trades.find((t) => t.code === sel.code) ?? null;
    if (!trade) return null;
    title = P.tradeTitle(trade.name);
    mult = trade.mult[hour]; perHa = trade.perHa[hour]; top = trade.top[hour]; seoulHa = trades?.seoulPerHa[hour] ?? null;
    const xs = trade.perHa.map((v) => v ?? -1);
    peakH = xs.some((v) => v >= 0) ? xs.indexOf(Math.max(...xs)) : null;
    ratio = multipleOf(trade.dayMean, trade.otherDayMean);
  } else {
    const c = grid?.cells.find((x) => x.id === sel.id);
    if (!c || !grid) return null;
    title = P.cellTitle;
    perHa = c.pop[hour] / 6.25; seoulHa = grid.seoul[hour] / 6.25;
    mult = multipleOf(c.pop[hour], grid.seoul[hour]); top = topPctOf(grid.seoulQ[hour], c.pop[hour]);
    peakH = c.pop.indexOf(Math.max(...c.pop));
    const day = (AREA_RULES.dayHours as readonly number[]).reduce((s2, h) => s2 + c.pop[h], 0) / AREA_RULES.dayHours.length;
    ratio = multipleOf(day, c.otherDayMean);
  }
  const rows: [string, string][] = [];
  if (peakH != null) rows.push([P.peak, P.peakVal(dt, peakH)]);
  if (ratio != null) rows.push([P.vsOther(dt), `${timesText(ratio)}배`]);
  if (trade) rows.push([P.buildings, P.count(trade.buildings)]);
  return (
    <div className={`o-pop-card${sheet ? ' sheet' : ''}`} role="dialog" aria-label={title}>
      <div className="o-row o-between" style={{ gap: 'var(--space-2)' }}>
        <span className="o-xs o-mf o-nw">{sel.kind === 'trade' ? P.selTrade(basis) : P.selCell(basis)}</span>
        <button type="button" className="o-icon-btn s32" aria-label={P.close} onClick={onClose}><Icon name="x" size={16} /></button>
      </div>
      <div className="o-lg o-b7 o-ell">{title}</div>
      {mult == null ? <p className="o-sm o-mf">{P.noData}</p> : (
        <>
          <div className="o-row" style={{ gap: 'var(--space-2)', alignItems: 'baseline', flexWrap: 'wrap' }}>
            <span className="o-2xl o-b7 o-num o-nw">{timesText(mult)}배</span><span className="o-sm o-nw">{P.vsSeoul}</span>
          </div>
          {perHa != null && seoulHa != null && <div className="o-xs o-mf" style={{ marginTop: 2 }}>{P.perHaLine(fmt(perHa), fmt(seoulHa), top != null ? UI.area.top(top) : null)}</div>}
        </>
      )}
      {rows.length > 0 && (
        <dl className="o-pop-card-rows">
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
      {trade && trade.buildings > 0 && (
        <button type="button" className="o-btn dark" style={{ width: '100%', marginTop: 'var(--space-3)' }} onClick={() => onOnly(trade!.code, trade!.name)}>{P.only}</button>
      )}
    </div>
  );
}

