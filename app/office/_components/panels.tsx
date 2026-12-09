'use client';
/* 왼쪽 패널 조각 (기획서 3-2, 3-3) — 검색, 이 지역 요약, 실거래 건물 목록, 필터 */
import { useEffect, useId, useRef, useState } from 'react';
import { AGE_OPTIONS, PERIOD_OPTIONS, FILTER_RANGE, KINDS, SEOUL_GU, ZONING_OPTIONS, type Kind, type Level } from '../_lib/constants';
import { DEFAULT_FILTER, cloneFilter, rangeLabel, type OfficeFilter, type RoadClass } from '../_lib/filters';
import { mdText, pct, ppy, pyText, rentPpy, won, ymText } from '../_lib/format';
import { KIND_LABEL, UI } from '../_lib/labels.ui';
import { api } from '../_lib/api';
import type { AreaSummary as Summary, ListRow, SearchItem } from '../_lib/types';
import { Chip, ErrorLine, EvidenceBadge, KindDot, RangeSlider, Skel, StatTriple, Thumb } from './bits';
import { Icon } from './icons';

/* ── 검색 ─────────────────────────────────────────────────────────────── */
export function SearchBox({ onPick }: { onPick: (item: SearchItem) => void }) {
  const id = useId();
  const [q, setQ] = useState('');
  const [found, setItems] = useState<SearchItem[] | null>(null);
  const [partial, setPartial] = useState(false);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(-1);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) return;
    const ac = new AbortController();
    const timer = setTimeout(() => {
      api.search(t, ac.signal).then((r) => { setItems(r.items); setPartial(!!r.partial); setCursor(-1); }).catch(() => { if (!ac.signal.aborted) { setItems([]); setPartial(true); } });
    }, 250);
    return () => { clearTimeout(timer); ac.abort(); };
  }, [q]);
  useEffect(() => {
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', out);
    return () => document.removeEventListener('mousedown', out);
  }, []);
  const items = q.trim().length >= 2 ? found : null;   // 두 글자 미만이면 지난 결과를 보여주지 않는다
  const pick = (it: SearchItem) => { setOpen(false); setQ(it.label); onPick(it); };

  return (
    <div className="o-search o-grow" ref={box}>
      <label htmlFor={id} className="o-sr">{UI.search.label}</label>
      <span className="ico"><Icon name="search" /></span>
      <input id={id} type="search" className="o-input search" placeholder={UI.search.placeholder} value={q} autoComplete="off"
        role="combobox" aria-expanded={open && items != null} aria-controls={`${id}-list`} aria-autocomplete="list"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!items?.length) { if (e.key === 'Escape') setOpen(false); return; }
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setCursor((c) => Math.min(items.length - 1, c + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
          else if (e.key === 'Enter') { e.preventDefault(); pick(items[Math.max(0, cursor)]); }
          else if (e.key === 'Escape') setOpen(false);
        }} />
      {open && items != null && (
        <div className="o-suggest" id={`${id}-list`} role="listbox">
          {items.map((it, i) => (
            <button key={`${it.type}-${it.label}-${i}`} type="button" role="option" aria-selected={i === cursor} onClick={() => pick(it)}>
              <span className="o-sm o-b5">{it.label}</span>
              {it.sub && <span className="o-xs o-mf">{it.sub}</span>}
            </button>
          ))}
          {!items.length && <p className="o-empty-line o-sm o-mf">{partial ? UI.search.partial : UI.search.none}</p>}
        </div>
      )}
    </div>
  );
}

/* ── 이 지역 요약 ─────────────────────────────────────────────────────── */
export function AreaSummary({ data, failed, onRetry }: { data: Summary | null; failed: boolean; onRetry: () => void }) {
  if (failed) return <ErrorLine onRetry={onRetry} />;
  const s = data;
  const when = s?.baseDate ? (s.delayed ? UI.summary.delayed : mdText(s.baseDate)) : null;
  return (
    <div className="o-area-summary">
      <div className="o-row o-between" style={{ marginBottom: 'var(--space-2)' }}>
        <h2 className="o-xs o-b6">{UI.summary.title}</h2>
        {s?.name && <span className="o-xs o-mf">{[s.name, when].filter(Boolean).join(' · ')}</span>}
      </div>
      {!s ? <Skel h={88} /> : (
        <StatTriple items={[
          { label: UI.summary.landPpy, value: ppy(s.landPpy), none: UI.none.deal, sub: UI.summary.dealsSub(s.dealN) },
          s.rent1fPpy == null && s.rent1fDong
            ? { label: UI.summary.rent1f, value: `${UI.summary.rentPrefix} ${rentPpy(s.rent1fDong.ppy, 0)}`, small: true,
                badge: <EvidenceBadge basis="nearby" />, sub: UI.summary.dongPublicSource(s.rent1fDong) }
            : { label: UI.summary.rent1f, value: s.rent1fPpy != null ? `${UI.summary.rentPrefix} ${rentPpy(s.rent1fPpy, 0)}` : null, none: UI.none.rent,
                sub: s.rent1fPublic ? UI.summary.publicSub : s.rent1fPpy != null ? UI.summary.surveySub(s.surveyN) : undefined },
          { label: UI.summary.vacancy, value: s.vacancy != null ? pct(s.vacancy * 100) : null, none: UI.none.rent, sub: UI.summary.vacancySub(s.vacancyQuarter) },
        ]} />
      )}
    </div>
  );
}

/* ── 실거래 건물 목록 ─────────────────────────────────────────────────── */
export function BuildingRow({ row, fav, onOpen, onFav }: { row: ListRow; fav: boolean; onOpen: () => void; onFav: () => void }) {
  const spec = [KIND_LABEL[row.kind], row.landArea ? `${UI.list.land} ${pyText(row.landArea)}` : null,
    row.totalArea ? `${UI.list.total} ${pyText(row.totalArea)}` : null, row.builtYear ? `${row.builtYear}년` : null].filter(Boolean).join(' · ');
  return (
    <div className="o-brow">
      <button type="button" className="o-brow-main" onClick={onOpen}>
        <Thumb url={row.photoUrl} map={{ lat: row.lat, lng: row.lng, kind: row.kind }} />
        <span className="o-grow o-col" style={{ gap: 2 }}>
          <span className="o-row o-between" style={{ gap: 'var(--space-2)', alignItems: 'baseline' }}>
            <span className="o-sm o-b6 o-nw o-ell">{row.jibun}</span>
            <span className="o-sm o-b7 o-num o-nw" style={{ flexShrink: 0 }}>{won(row.amount) ?? <span className="o-mf" style={{ fontWeight: 400 }}>{UI.none.deal}</span>}</span>
          </span>
          <span className="o-xs o-mf o-clamp2"><KindDot kind={row.kind} /> {spec}</span>
          <span className="o-xs o-mf o-nw">{ymText(row.ym)}</span>
        </span>
      </button>
      <button type="button" className={`o-icon-btn s32${fav ? '' : ' muted'}`} aria-label={UI.fav.label} aria-pressed={fav} onClick={onFav}>
        <Icon name="heart" filled={fav} />
      </button>
    </div>
  );
}

export interface ListState { rows: ListRow[]; nextCursor: string | null; loading: boolean; failed: boolean }
export function BuildingList(p: {
  level: Level; state: ListState; favs: Set<number>; filterOn: boolean;
  onOpen: (r: ListRow) => void; onFav: (id: number) => void; onMore: () => void; onRetry: () => void; onChangeFilter: () => void;
}) {
  const { state } = p;
  const more = useRef<HTMLDivElement>(null);
  // 끝까지 내리면 이어서 불러온다 (20개씩)
  useEffect(() => {
    const n = more.current;
    if (!n || !state.nextCursor || state.loading) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) p.onMore(); }, { rootMargin: '120px' });
    io.observe(n);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.nextCursor, state.loading]);

  if (p.level !== 'parcel') return <div className="o-empty"><p className="o-sm o-mf">{UI.list.zoomIn}</p></div>;
  if (state.failed) return <ErrorLine onRetry={p.onRetry} />;
  if (state.loading && !state.rows.length) {
    return <div className="o-rows">{[0, 1, 2, 3].map((i) => <div key={i} className="o-brow"><Skel w={56} h={56} /><div className="o-grow o-col" style={{ gap: 6 }}><Skel w="70%" h={16} /><Skel h={12} /><Skel w="30%" h={12} /></div></div>)}</div>;
  }
  if (!state.rows.length) {
    return (
      <div className="o-empty">
        <p className="o-sm">{UI.list.empty}</p>
        <button type="button" className="o-link" onClick={p.onChangeFilter}>{UI.list.changeFilter}</button>
      </div>
    );
  }
  return (
    <div className="o-rows">
      {state.rows.map((r) => <BuildingRow key={r.id} row={r} fav={p.favs.has(r.id)} onOpen={() => p.onOpen(r)} onFav={() => p.onFav(r.id)} />)}
      {state.nextCursor && <div ref={more} style={{ padding: 'var(--space-3) 0' }}><Skel h={16} w="40%" /></div>}
    </div>
  );
}

/* ── 필터 (데스크톱은 왼쪽 패널 자리, 모바일은 전체 화면) ──────────────── */
function Group({ title, right, children }: { title: string; right?: string; children: React.ReactNode }) {
  return (
    <div className="o-col" style={{ gap: 'var(--space-2)' }} role="group" aria-label={title}>
      <div className="o-row o-between"><span className="o-xs o-b6 o-mf">{title}</span>{right && <span className="o-sm o-b6 o-num">{right}</span>}</div>
      {children}
    </div>
  );
}
export function FilterSheet({ value, onChange, onClose }: { value: OfficeFilter; onChange: (f: OfficeFilter) => void; onClose: () => void }) {
  const [count, setCount] = useState<number | null>(null);
  const [unknown, setUnknown] = useState<{ zoning: number | null; road: number | null }>({ zoning: null, road: null });
  // 조건을 바꿀 때마다 하단 버튼의 숫자가 바로 바뀐다
  useEffect(() => {
    const ac = new AbortController();
    const t = setTimeout(() => { api.count(value, ac.signal).then((r) => { setCount(r.count); setUnknown(r.unknown ?? { zoning: null, road: null }); }).catch(() => { if (!ac.signal.aborted) setCount(null); }); }, 120);
    return () => { clearTimeout(t); ac.abort(); };
  }, [value]);
  const set = (patch: Partial<OfficeFilter>) => onChange({ ...cloneFilter(value), ...patch });
  const toggle = <T,>(xs: T[], x: T): T[] => (xs.includes(x) ? xs.filter((v) => v !== x) : [...xs, x]);
  const F = UI.filter;
  return (
    <div className="o-filter" role="dialog" aria-label={F.title}>
      <div className="o-filter-top">
        <div className="o-sheet-head">
          <h2 className="o-base o-b7">{F.title}</h2>
          <button type="button" className="o-icon-btn s44" style={{ marginRight: -10 }} aria-label={F.close} onClick={onClose}><Icon name="x" /></button>
        </div>
      </div>
      <div className="o-filter-body">
        <Group title={F.gu}>
          <div className="o-chips scroll">
            {SEOUL_GU.map((g) => <Chip key={g.code} on={value.gu.includes(g.code)} onClick={() => set({ gu: toggle(value.gu, g.code) })}>{g.name}</Chip>)}
          </div>
        </Group>
        <Group title={F.kind}>
          <div className="o-chips">
            {KINDS.map((k: Kind) => <Chip key={k} on={value.kinds.includes(k)} onClick={() => set({ kinds: toggle(value.kinds, k) })}>{KIND_LABEL[k]}</Chip>)}
          </div>
        </Group>
        <Group title={F.price} right={rangeLabel(value.price, FILTER_RANGE.price, '억')}>
          <RangeSlider {...FILTER_RANGE.price} value={value.price} labels={[F.minOf(F.price), F.maxOf(F.price)]} text={(v) => `${v}억`}
            onChange={(v) => set({ price: [v[0], v[1]] })} />
        </Group>
        <Group title={F.land} right={rangeLabel(value.land, FILTER_RANGE.land, '평')}>
          <RangeSlider {...FILTER_RANGE.land} value={value.land} labels={[F.minOf(F.land), F.maxOf(F.land)]} text={(v) => `${v}평`}
            onChange={(v) => set({ land: [v[0], v[1]] })} />
        </Group>
        <Group title={F.age}>
          <div className="o-chips">
            {AGE_OPTIONS.map((n) => <Chip key={n} on={value.age === n} onClick={() => set({ age: n })}>{F.ageWithin(n)}</Chip>)}
            <Chip on={value.age == null} onClick={() => set({ age: null })}>{F.ageAny}</Chip>
          </div>
        </Group>
        <Group title={F.road}>
          <div className="o-chips">
            {(['main', 'back'] as RoadClass[]).map((r) => (
              <Chip key={r} on={value.road.includes(r)} onClick={() => set({ road: toggle(value.road, r) })}>{r === 'main' ? F.roadMain : F.roadBack}</Chip>
            ))}
          </div>
          {value.road.length > 0 && !!unknown.road && <p className="o-xs o-mf" data-unknown="road">{F.unknownRoad(unknown.road)}</p>}
        </Group>
        <Group title={F.zoning}>
          <div className="o-chips">
            {ZONING_OPTIONS.map((z) => <Chip key={z.key} on={value.zoning.includes(z.key)} onClick={() => set({ zoning: toggle(value.zoning, z.key) })}>{z.label}</Chip>)}
          </div>
          {value.zoning.length > 0 && !!unknown.zoning && <p className="o-xs o-mf" data-unknown="zoning">{F.unknownZoning(unknown.zoning)}</p>}
        </Group>
        <Group title={F.period}>
          <div className="o-chips">
            {PERIOD_OPTIONS.map((n) => <Chip key={n} on={value.period === n} onClick={() => set({ period: n })}>{F.periodWithin(n)}</Chip>)}
            <Chip on={value.period == null} onClick={() => set({ period: null })}>{F.periodAll}</Chip>
          </div>
        </Group>
      </div>
      <div className="o-filter-foot">
        <button type="button" className="o-link h48" onClick={() => onChange(cloneFilter(DEFAULT_FILTER))}>{F.reset}</button>
        <button type="button" className="o-btn primary big" onClick={onClose}>{F.apply(count)}</button>
      </div>
    </div>
  );
}
