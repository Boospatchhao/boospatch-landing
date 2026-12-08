'use client';
/* ==========================================================================
   주변 상권 블록 (기획서 12장, 캔버스 C-13 · C-14)
   입지 결론 → 상권 구조 → 유동인구 → 지하철 → 주변 금융 지점. 영역마다 기준 시점과 출처.
   · 결론은 규칙으로 만든 문장이고, 근거가 된 조건과 숫자를 같이 보여준다. 점수·등급 없음
   · 숫자가 없는 영역은 "자료 없음"
   · 모바일은 상권 구조 ~ 금융 지점을 접어 두고 제목과 대표 숫자 하나만 보여준다
   ========================================================================== */
import { useEffect, useState, type ReactNode } from 'react';
import { FINANCE, lineIconOnLight, lineToken } from '../_lib/constants';
import type { Condition } from '../_lib/area';
import type { Branch, BranchKind } from '../_lib/finance';
import { distText, mdText, monthly, pct } from '../_lib/format';
import { UI } from '../_lib/labels.ui';
import { api } from '../_lib/api';
import type { AreaBlock as Area, FinanceResponse, LivingBlock, StationBlock, TradeBlock } from '../_lib/types';
import { dayNight as dayNightOf, diffSummary, multipleOf, timesText, topPctOf, type DayType } from '../_lib/population';
import { Chip, ErrorLine, Skel, SourceLine, StatTriple } from './bits';
import { Icon } from './icons';

const A = UI.area;
const share = (v: number | null | undefined, digits = 0) => (v == null ? null : pct(v * 100, digits));
const times = (v: number) => (v >= 10 ? v.toFixed(0) : v.toFixed(1));
const ymLabel = (ym: string | null) => (ym && ym.length >= 6 ? `${Number(ym.slice(4, 6))}월` : null);
const count = (n: number) => (n >= 10_000 ? `${(n / 10_000).toFixed(1).replace(/\.0$/, '')}만` : Math.round(n).toLocaleString('ko-KR'));
const B = ({ children }: { children: ReactNode }) => <b className="o-b7">{children}</b>;

export interface AreaState { area: Area | null; failed: boolean; retry: () => void }
/** 건물 상세 첫 응답과 따로 부른다. 상세가 먼저 뜨고 이 블록은 Skeleton 뒤에 채워진다 */
export function useArea(buildingId: number): AreaState {
  const [state, setState] = useState<{ id: number; area: Area | null; failed: boolean }>({ id: buildingId, area: null, failed: false });
  const [n, setN] = useState(0);
  useEffect(() => {
    const ac = new AbortController();
    api.area(buildingId, ac.signal)
      .then((area) => setState({ id: buildingId, area, failed: false }))
      .catch(() => { if (!ac.signal.aborted) setState({ id: buildingId, area: null, failed: true }); });
    return () => ac.abort();
  }, [buildingId, n]);
  const fresh = state.id === buildingId;
  return { area: fresh ? state.area : null, failed: fresh && state.failed, retry: () => setN((x) => x + 1) };
}

interface Props {
  buildingId: number;
  state: AreaState;
  foldable: boolean;                               // 모바일: 영역 2~5 접힘
  highlight: string | null;
  onBranches: (list: Branch[] | null) => void;     // 지도에 반경 500m 와 지점을 그린다
  onHighlight: (id: string | null) => void;
  popTime: { dt: DayType; hour: number };
}

export default function AreaBlock({ buildingId, state, foldable, highlight, onBranches, onHighlight, popTime }: Props) {
  const { area, failed, retry } = state;
  const [fin, setFin] = useState<{ id: number; data: FinanceResponse | null }>({ id: buildingId, data: null });
  useEffect(() => {
    const ac = new AbortController();
    api.finance(buildingId, ac.signal).then((data) => { setFin({ id: buildingId, data }); onBranches(data.available ? data.branches : null); })
      .catch(() => { if (!ac.signal.aborted) setFin({ id: buildingId, data: { available: false } as FinanceResponse }); });
    return () => { ac.abort(); onBranches(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildingId]);
  const finance = fin.id === buildingId ? fin.data : null;

  return (
    <section aria-label={A.title}>
      <div className="o-sec-head">
        <h2 className="o-sm o-b7">{A.title}</h2>
        {area?.builtAt && <span className="o-xs o-mf o-nw">{mdText(area.builtAt)}</span>}
      </div>
      {failed ? <ErrorLine onRetry={retry} /> : !area ? (
        <div className="o-col" style={{ gap: 'var(--space-3)' }} aria-busy="true"><Skel h={220} /><Skel h={88} /><Skel h={88} /></div>
      ) : area.pending ? (
        <>
          {/* 요약 표에 아직 없는 건물: 통계는 다음 수집 때 들어온다. 금융 지점은 요청 때 세므로 그대로 보여준다 */}
          <p className="o-sm o-mf" data-area-pending>{A.pending}</p>
          <Part title={A.finance.title} head={A.finance.head} foldable={foldable}
            lead={finance?.available ? A.ev.cluster(finance.securities, finance.banks) : A.none}>
            <Finance f={finance} highlight={highlight} onHighlight={onHighlight} />
          </Part>
        </>
      ) : (
        <>
          <Conclusion area={area} />
          {foldable && <div style={{ height: 'var(--space-5)' }} />}
          <Part title={A.trade.title} head={area.trade ? A.trade.head(area.trade.name, A.quarterShort(area.trade.quarter)) : A.none}
            foldable={foldable} lead={area.trade?.salesMonthly != null ? `${A.trade.month} ${monthly(area.trade.salesMonthly)}` : A.none}>
            {area.trade ? <Trade t={area.trade} /> : <p className="o-sm o-mf">{A.trade.none}</p>}
          </Part>
          <Part title={A.living.title} head={area.living ? A.living.head(ymLabel(area.living.period?.split('~')[1] ?? null) ?? '') : A.none}
            foldable={foldable} lead={area.living ? A.people(area.living.peakPop) : A.none}>
            {area.living ? (area.living.compare ? <LivingCompared key={popTime.dt} l={area.living} t={area.trade} time={popTime} /> : <Living l={area.living} t={area.trade} />)
              : <p className="o-sm o-mf">{A.living.none}</p>}
          </Part>
          <Part title={A.subway.title} head={A.subway.head}
            foldable={foldable} lead={area.subway.stations[0]?.dailyAvg != null ? A.subway.daily(A.people(area.subway.stations[0].dailyAvg!)) : A.none}>
            <Subway stations={area.subway.stations} hourlyYm={area.subway.hourlyYm} />
          </Part>
          <Part title={A.finance.title} head={A.finance.head} foldable={foldable}
            lead={finance?.available ? A.ev.cluster(finance.securities, finance.banks) : A.none}>
            <Finance f={finance} highlight={highlight} onHighlight={onHighlight} />
          </Part>
        </>
      )}
    </section>
  );
}

/* ── 영역 머리. 모바일은 접힌 채 제목과 대표 숫자 하나 ── */
function Part({ title, head, lead, foldable, children }: { title: string; head: string; lead: string; foldable: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!foldable) {
    return (
      <>
        <div className="o-area-head"><h3 className="o-base o-b7">{title}</h3><span className="o-xs o-mf o-nw">{head}</span></div>
        {children}
      </>
    );
  }
  return (
    <>
      <button type="button" className="o-fold" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ marginTop: open ? 'var(--space-5)' : 0 }}>
        <span className="o-col" style={{ gap: 2, minWidth: 0 }}>
          <span className="o-base o-b7">{title}</span>
          <span className="o-xs o-mf">{head}</span>
        </span>
        <span className="o-row" style={{ gap: 'var(--space-2)', flexShrink: 0 }}>
          <span className="o-sm o-b7 o-num">{lead}</span>
          <span style={{ display: 'flex', transform: open ? 'rotate(180deg)' : undefined }} aria-hidden="true"><Icon name="chevron" /></span>
        </span>
      </button>
      {open && <div style={{ padding: 'var(--space-3) 0 var(--space-5)' }}>{children}</div>}
    </>
  );
}

/* ── 1. 입지 결론 ── */
export function typeSentence(area: Area | null): string | null {
  return area?.conclusion.type ? A.type[area.conclusion.type] : null;
}
function evidence(c: Condition, area: Area): string {
  const t = area.trade, l = area.living, s = area.subway.stations[0];
  switch (c.key) {
    case 'workers': return t?.workers != null ? A.ev.workers(A.people(t.workers), t.workersTopPct != null ? A.top(t.workersTopPct) : null) : A.none;
    case 'daytime': {
      // 13-3: 근거는 22자 안쪽. 서울 상업지 평균 대비(12-13)가 있으면 그 숫자 하나만
      const x14 = l?.compare ? multipleOf(l.weekday[14], l.compare.seoul.wd[14]) : null;
      if (x14 != null) return A.ev.daytimeRef(timesText(x14));
      if (l?.dayNight == null) return A.none;
      return A.ev.dayNight(times(l.dayNight >= 1 ? l.dayNight : 1 / l.dayNight), l.dayNight >= 1);
    }
    case 'income': return A.none;
    case 'station': return !s ? A.none : !s.within ? A.ev.noStation : A.ev.station(s.name, distText(s.distM), s.topPct != null ? A.top(s.topPct) : null);
    case 'cluster': {
      const f = area.finance;
      if (!f.available) return A.none;
      // 조건은 증권사·은행으로만 판정하고, 저축은행·상호금융은 근거에만 같이 (13-5)
      return f.savings != null || f.coops != null ? A.ev.clusterAll(f.securities ?? 0, f.banks ?? 0, f.savings ?? 0, f.coops ?? 0) : A.ev.cluster(f.securities ?? 0, f.banks ?? 0);
    }
  }
}
function Conclusion({ area }: { area: Area }) {
  const c = area.conclusion;
  const line = A.metLine(c.conditions.length, c.met, c.conditions.length - c.total);
  return (
    <div className="o-conc">
      <div className="o-xs o-b6">{A.typeLabel}</div>
      <p className="o-lg o-b7" style={{ marginTop: 2 }}>{c.type ? A.type[c.type] : A.typeNone}</p>
      <p className="o-sm" style={{ marginTop: 'var(--space-2)' }}>
        {c.total > 0 ? <>{line[0]}<B>{line[1]}</B>{line[2]}{c.bonus && `. ${A.bonus}`}</> : A.noConditions}
      </p>
      <ul className="o-conds">
        {c.conditions.map((x) => (
          <li key={x.key}>
            <span className={`o-cond-mark ${x.state}`} role="img" aria-label={A.condState[x.state]}>
              <Icon name={x.state === 'met' ? 'check' : 'minus'} size={14} />
            </span>
            <span className={`lab o-sm ${x.state === 'met' ? 'o-b6' : 'o-mf'}`}>{A.cond[x.key][x.state === 'met' ? 0 : 1]}</span>
            <span className="ev o-xs o-mf o-num">{evidence(x, area)}</span>
          </li>
        ))}
      </ul>
      <p className="o-xs" style={{ marginTop: 'var(--space-3)' }}>{A.notice}</p>
    </div>
  );
}

/* ── 2. 상권 구조 ── */
function Trade({ t }: { t: TradeBlock }) {
  const T = A.trade;
  const yoy = t.salesYoy == null ? undefined
    : Math.abs(t.salesYoy) < 0.005 ? T.yoyFlat : t.salesYoy > 0 ? T.yoyUp(pct(t.salesYoy * 100, 0)!) : T.yoyDown(pct(-t.salesYoy * 100, 0)!);
  const max = Math.max(1, ...t.rows.map((r) => r.perStore ?? 0));
  const mixText = t.mix.map((m) => `${m.name} ${share(m.share)}`).join(', ');
  return (
    <>
      {t.basis === 'near' && t.distM != null && <p className="o-xs o-mf" style={{ marginBottom: 'var(--space-2)' }}>{T.near(Math.round(t.distM / 10) * 10)}</p>}
      <StatTriple items={[
        { label: T.sales, value: t.salesMonthly != null ? `${T.month} ${monthly(t.salesMonthly)}` : null, none: A.none, sub: yoy },
        { label: T.stores, value: T.storeCount(t.stores),
          sub: t.openRate != null && t.closeRate != null ? T.openClose(share(t.openRate, 1)!, share(t.closeRate, 1)!) : undefined },
        { label: T.change, value: t.changeName, none: A.none, sub: T.changeSub },
      ]} />
      <div className="o-xs o-b6 o-mf" style={{ marginTop: 'var(--space-5)' }}>{T.mix}</div>
      <div className="o-mix" role="img" aria-label={`${T.mixAria}. ${mixText}`}>
        {t.mix.map((m, i) => <span key={m.name} className={i < t.mix.length - 1 || t.mix.length <= 5 ? `c${i}` : 'cx'} style={{ width: `${m.share * 100}%` }} />)}
      </div>
      <div className="o-mix-legend">
        {t.mix.map((m, i) => (
          <span key={m.name}>
            <span aria-hidden="true" className={`o-sw ${i < t.mix.length - 1 || t.mix.length <= 5 ? `c${i}` : 'cx'}`} />
            <span className="o-grow">{m.name}</span><b className="o-b7 o-num">{share(m.share)}</b>
          </span>
        ))}
      </div>
      <div style={{ marginTop: 'var(--space-5)' }}>
        <table className="o-table h52">
          <thead><tr>
            <th scope="col" className="l" style={{ width: '40%' }}>{T.colInd}</th>
            <th scope="col" style={{ width: '22%' }}>{T.colStores}</th>
            <th scope="col" style={{ width: '38%' }}>{T.colPerStore}</th>
          </tr></thead>
          <tbody>
            {t.rows.map((r, i) => (
              <tr key={r.name}>
                <td className="l ell" title={r.name}><span aria-hidden="true" className={`o-sw c${i}`} style={{ marginRight: 6, verticalAlign: 'middle' }} />{r.name}</td>
                <td>{T.storeCount(r.stores)}</td>
                <td>{r.perStore != null ? (
                  <><span className="o-b7">{T.month} {monthly(r.perStore)}</span>
                    <span className="o-meter"><span className={`c${i}`} style={{ width: `${Math.round((r.perStore / max) * 100)}%` }} /></span></>
                ) : <span className="o-xs o-mf">{A.none}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="o-sm" style={{ marginTop: 'var(--space-3)' }}>
        {t.peakSlot && <>{T.slot('', '')[0]}<B>{share(t.peakSlot.share)}</B>{T.slot('', t.peakSlot.label)[2]}. </>}
        {t.weekdayShare != null && <>{T.weekday('')[0]}<B>{share(t.weekdayShare)}</B>{T.weekday('')[2]}. </>}
        {t.ages && <>{T.ages(t.ages.label, '')[0]}<B>{share(t.ages.share)}</B>{T.ages('', '')[2]}</>}
      </p>
      {t.salesTopPct != null && <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>{T.rank(A.top(t.salesTopPct))}</p>}
      <SourceLine>{T.source(A.quarter(t.quarter))}</SourceLine>
    </>
  );
}

/* ── 3. 유동인구 ── */
function Living({ l, t }: { l: LivingBlock; t: TradeBlock | null }) {
  const L = A.living;
  const max = Math.max(1, ...l.weekday, ...(l.weekend ?? []));
  const scope = l.scope === 'grid' ? L.scopeGrid : L.scopeDong;
  const wePeak = l.weekend ? l.weekend.indexOf(Math.max(...l.weekend)) : null;
  const dn = l.dayNight;
  const ww = l.weekdayWeekend;
  const wwText = ww != null ? L.wdWe(times(ww >= 1 ? ww : 1 / ww), ww >= 1) : null;
  return (
    <>
      <StatTriple items={[
        { label: L.dayPop, value: A.people(l.peakPop), sub: L.peakSub(l.peakHour, scope) },
        { label: L.dayNight, value: dn != null ? L.times(times(dn >= 1 ? dn : 1 / dn)) : null, none: A.none,
          sub: dn != null ? (dn >= 1 ? L.dayMore : L.nightMore) : undefined },
        { label: L.workers, value: t?.workers != null ? A.people(t.workers) : null, none: A.none,
          sub: L.workersSub(t?.workersTopPct != null ? A.top(t.workersTopPct) : null) },
      ]} />
      <div className="o-xs o-b6 o-mf" style={{ marginTop: 'var(--space-5)' }}>{L.chart}</div>
      <div className="o-hours" role="img"
        aria-label={L.chartAria(l.peakHour, A.people(l.peakPop), wePeak, wePeak != null && l.weekend ? A.people(l.weekend[wePeak]) : null)}>
        {l.weekday.map((v, h) => (
          <span key={h}>
            <span className="bar" style={{ height: Math.max(1, Math.round((v / max) * 100)) }} />
            {l.weekend && <span className="line" style={{ bottom: Math.round((l.weekend[h] / max) * 100) }} />}
          </span>
        ))}
      </div>
      <div className="o-row o-between o-xs o-mf o-num" style={{ marginTop: 4 }}><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>24시</span></div>
      <div className="o-row o-xs" style={{ gap: 'var(--space-4)', marginTop: 'var(--space-2)' }}>
        <span className="o-row" style={{ gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--blue-300)' }} />{L.weekday}</span>
        {l.weekend && <span className="o-row" style={{ gap: 6 }}><span aria-hidden="true" style={{ width: 12, height: 2, background: 'var(--foreground)' }} />{L.weekend}</span>}
      </div>
      <p className="o-sm" style={{ marginTop: 'var(--space-3)' }}>
        {wwText && <>{wwText[0]}<B>{wwText[1]}</B>{wwText[2]}. </>}
        {l.ages && <>{L.ages(l.ages.label, '')[0]}<B>{share(l.ages.share)}</B>{L.ages('', '')[2]}</>}
      </p>
      <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>{L.note}</p>
      {l.scope === 'dong' && <p className="o-xs o-mf" style={{ marginTop: 'var(--space-1)' }}>{L.dongNote}</p>}
      <SourceLine>{L.source}</SourceLine>
    </>
  );
}

/* ── 3. 유동인구, 서울 상업지 평균 대비 (기획서 12-13, 캔버스 C-17) ── */
const bare = (n: number) => A.people(n).replace(/\s*명$/, '');
function Badge({ up, children }: { up: boolean; children: ReactNode }) {
  return <span className={`o-cmp${up ? ' up' : ''}`}><Icon name={up ? 'up' : 'down'} size={12} />{children}</span>;
}
function LivingCompared({ l, t, time }: { l: LivingBlock; t: TradeBlock | null; time: { dt: DayType; hour: number } }) {
  const L = A.living;
  const c = l.compare!;
  const [dt, setDt] = useState<DayType>(time.dt);   // 지도에서 요일 구분을 바꾸면 key 로 새로 만든다
  const hoursOf = (d: DayType) => (d === 'wd' ? l.weekday : l.weekend ?? l.weekday);
  const h = time.hour;
  const here = hoursOf(time.dt);
  const v = here[h];
  // 지도와 같은 기준 (다음 작업 [2]): 서울 상업지 평균 1ha당 인구. 이 주변(9칸 = 56.25ha)과 같은 넓이로 맞춰 견준다
  const AREA_HA = 56.25;
  const seoulArea = (d: DayType) => (c.seoulPerHa?.[d] ?? c.seoul[d].map((x) => x / AREA_HA)).map((x) => x * AREA_HA);
  const seoulV = seoulArea(time.dt)[h];
  const x = multipleOf(v, seoulV);
  const top = topPctOf(c.seoulQ[time.dt][h], v);
  const basis = L.basis(time.dt, h), basisAt = L.basisAt(time.dt, h);
  const lead = L.lead(basis, x != null ? timesText(x) : '-', top != null ? A.top(top) : null);
  // 낮과 밤: 이 주변 ÷ 서울 상업지
  const dn = l.dayNight, seoulDn = dayNightOf(seoulArea('wd'));
  const dnRatio = multipleOf(dn, seoulDn);
  // 시간대별 차트
  const area = hoursOf(dt), ref = seoulArea(dt);
  const max = Math.max(1, ...area, ...ref);
  const diff = diffSummary(area, ref);
  const diffLine = diff ? L.diff(diff.side, L.range(diff.from, diff.to)) : null;
  // 같은 넓이 비교 4줄
  const rows = [
    { name: L.rowHere, v, me: true },
    c.dong ? { name: L.rowDong(c.dong.name), v: c.dong[time.dt][h], me: false } : null,
    c.gu ? { name: L.rowGu(c.gu.name), v: c.gu[time.dt][h], me: false } : null,
    { name: L.rowSeoul, v: seoulV, me: false },
  ].filter(Boolean) as { name: string; v: number; me: boolean }[];
  const rmax = Math.max(1, ...rows.map((r) => r.v));
  return (
    <>
      <div className="o-pop-lead">
        <p className="o-sm">{lead[0]}<B>{lead[1]}</B>{lead[2]}{lead[3] && <B>{lead[3]}</B>}{lead[4]}</p>
        {top != null && (
          <>
            <div className="o-pop-bar" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((i) => <i key={i} className={`o-lv${i}`} />)}
              <span className="me" style={{ left: `${Math.min(97, Math.max(3, 100 - top))}%` }} />
            </div>
            <div className="o-row o-between o-xs o-mf" style={{ marginTop: 4 }}>{L.scale.map((s) => <span key={s}>{s}</span>)}</div>
          </>
        )}
      </div>
      <StatTriple items={[
        { label: L.popAt(basis), value: A.people(v),
          sub: <>{x != null && <Badge up={x >= 1}>{L.badgeTimes(timesText(x))}</Badge>}<div>{L.peakSub(h, L.scopeGrid)}</div></> },
        { label: L.dayNight, value: dn != null ? L.times(times(dn)) : null, none: A.none,
          sub: dnRatio != null && seoulDn != null ? <><Badge up={dnRatio >= 1}>{dnRatio >= 1 ? L.badgeBigger(timesText(dnRatio)) : L.badgeTimes(timesText(dnRatio))}</Badge><div>{L.seoulDayNight(timesText(seoulDn))}</div></> : undefined },
        { label: L.workers, value: t?.workers != null ? A.people(t.workers) : null, none: A.none,
          sub: <>{t?.workersTopPct != null && <Badge up={t.workersTopPct <= 50}>{A.top(t.workersTopPct)}</Badge>}<div>{L.workersSub(null)}</div></> },
      ]} />
      <div className="o-row o-between" style={{ marginTop: 'var(--space-5)' }}>
        <span className="o-xs o-b6 o-mf">{L.chart}</span>
        {l.weekend && (
          <span className="o-seg" role="group" aria-label={`${L.weekday} ${L.weekend}`}>
            <button type="button" aria-pressed={dt === 'wd'} onClick={() => setDt('wd')}>{L.weekday}</button>
            <button type="button" aria-pressed={dt === 'we'} onClick={() => setDt('we')}>{L.weekend}</button>
          </span>
        )}
      </div>
      <div className="o-hours2" role="img" aria-label={L.chartAria2(h, A.people(area[h]), A.people(ref[h]))}>
        {area.map((a, i) => (
          <span key={i} className={i === h && dt === time.dt ? 'now' : undefined}>
            <span className="bar" style={{ height: Math.max(1, Math.round((a / max) * 110)) }} />
            <span className="ref" style={{ bottom: Math.round((ref[i] / max) * 110) }} />
          </span>
        ))}
      </div>
      <div className="o-row o-between o-xs o-mf o-num" style={{ marginTop: 4 }}><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>24시</span></div>
      <div className="o-row o-xs" style={{ gap: 'var(--space-4)', marginTop: 'var(--space-2)' }}>
        <span className="o-row" style={{ gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--orange-300)' }} />{L.legendHere}</span>
        <span className="o-row" style={{ gap: 6 }}><span aria-hidden="true" style={{ width: 14, borderTop: '2px dashed var(--foreground)' }} />{L.legendRef}</span>
      </div>
      {diffLine && <p className="o-sm" style={{ marginTop: 'var(--space-3)' }}>{diffLine[0]}<B>{diffLine[1]}</B>{diffLine[2]}</p>}

      <div className="o-xs o-b6 o-mf" style={{ marginTop: 'var(--space-6)' }}>{L.sameArea(basisAt)}</div>
      <div className="o-col" style={{ gap: 4, marginTop: 'var(--space-2)' }}>
        {rows.map((r) => (
          <div key={r.name} className={`o-cmpbar${r.me ? ' me' : ''}`}>
            <span className={`nm o-sm${r.me ? ' o-b7' : ''}`}>{r.name}</span>
            <span className="tr" aria-hidden="true"><span style={{ width: `${Math.round((r.v / rmax) * 100)}%` }} /></span>
            <span className={`v o-sm${r.me ? ' o-b7' : ''}`}>{bare(r.v)}</span>
            <span className="x o-xs o-mf">{!r.me && r.v > 0 ? `${timesText(v / r.v)}배` : ''}</span>
          </div>
        ))}
      </div>
      <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>{L.sameNote}</p>

      {c.nearby.length > 0 && (
        <div style={{ marginTop: 'var(--space-6)' }}>
          <table className="o-table">
            <thead><tr>
              <th scope="col" className="l" style={{ width: '46%' }}>{L.colNearby}</th>
              <th scope="col" style={{ width: '27%' }}>{L.perHaCol}</th>
              <th scope="col" style={{ width: '27%' }}>{L.colRatio}</th>
            </tr></thead>
            <tbody>
              <tr className="own"><td className="l"><B>{L.nearHere}</B></td><td><B>{bare(v / AREA_HA)}</B></td><td><B>{x != null ? `${timesText(x)}배` : A.none}</B></td></tr>
              {c.nearby.map((n) => {
                const nv = n[time.dt][h];
                const nx = (time.dt === 'wd' ? n.wdMult : n.weMult)[h];
                return <tr key={n.name}><td className="l" title={L.tradeName(n.name, distText(n.distM))}>
                  <span className="o-row" style={{ gap: 4 }}><span className="o-ell">{L.tradeName(n.name, '')}</span><span className="o-nw o-mf o-xs">{distText(n.distM)}</span></span></td>
                  <td>{nv != null ? bare(nv) : A.none}</td><td>{nx != null ? `${timesText(nx)}배` : A.none}</td></tr>;
              })}
            </tbody>
          </table>
          <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>{L.nearbyNote}</p>
        </div>
      )}
      <p className="o-xs o-mf" style={{ marginTop: 'var(--space-3)' }}>{L.refNote}</p>
      <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>{L.note}</p>
      <SourceLine>{L.source}</SourceLine>
    </>
  );
}

/* ── 4. 지하철 ── */
function lineBadge(lines: string[]): string {
  const m = /^(\d)호선/.exec(lines.find((x) => /^\d호선/.test(x)) ?? '');
  return m ? m[1] : (lines[0] ?? '').slice(0, 1);
}
function Trend({ series }: { series: { ym: string; avg: number }[] }) {
  if (series.length < 2) return null;
  const lo = Math.min(...series.map((s) => s.avg)), hi = Math.max(...series.map((s) => s.avg));
  const x = (i: number) => (i / (series.length - 1)) * 132, y = (v: number) => (hi === lo ? 16 : 29 - ((v - lo) / (hi - lo)) * 26);
  const pts = series.map((s, i) => `${x(i).toFixed(1)},${y(s.avg).toFixed(1)}`).join(' ');
  return (
    <svg width="132" height="32" viewBox="0 0 132 32" role="img" aria-label={A.subway.trendAria} style={{ display: 'block', flexShrink: 0, overflow: 'visible' }}>
      <polyline points={pts} style={{ fill: 'none', stroke: 'var(--foreground)', strokeWidth: 1.5, strokeLinejoin: 'round', strokeLinecap: 'round' }} />
      <circle cx={x(series.length - 1)} cy={y(series[series.length - 1].avg)} r="2.5" style={{ fill: 'var(--foreground)' }} />
    </svg>
  );
}
const yoyText = (v: number | null) => (v == null ? null
  : Math.abs(v) < 0.005 ? A.trade.yoyFlat : v > 0 ? A.trade.yoyUp(pct(v * 100, 0)!) : A.trade.yoyDown(pct(-v * 100, 0)!));

function Subway({ stations, hourlyYm }: { stations: StationBlock[]; hourlyYm: string | null }) {
  const S = A.subway;
  if (!stations.length) return <p className="o-sm o-mf">{S.none}</p>;
  const head = (s: StationBlock) => (
    <div className="o-row o-sub-head" style={{ gap: 'var(--space-2)' }}>
      <span className="o-line-badge" aria-hidden="true" style={{ background: `var(${lineToken(s.lines)})`, color: `var(${lineIconOnLight(lineToken(s.lines)) ? '--foreground' : '--background'})` }}>{lineBadge(s.lines)}</span>
      <span className="o-base o-b7 o-nw">{s.name}</span>
      <span className="o-xs o-mf o-num o-nw">{distText(s.distM)}</span>
      <span className="o-nw" style={{ marginLeft: 'auto', textAlign: 'right' }}>
        <span className="o-base o-b7 o-num" style={{ display: 'block' }}>{s.dailyAvg != null ? S.daily(A.people(s.dailyAvg)) : A.none}</span>
        {s.topPct != null && <span className="o-xs o-mf" style={{ display: 'block' }}>{S.rank(A.top(s.topPct))}</span>}
      </span>
    </div>
  );
  const [first, ...rest] = stations;
  const am = first.amRatio;
  const amMax = Math.max(1, first.amAlight ?? 0, first.amRide ?? 0);
  const amLine = am == null ? null : am >= 1 ? S.amMore(times(am)) : S.amLess(times(1 / am));
  return (
    <>
      {!first.within && <p className="o-sm" style={{ marginBottom: 'var(--space-3)' }}>{S.farOnly(first.name, distText(first.distM))}</p>}
      <div className="o-card">
        {head(first)}
        {first.amAlight != null && first.amRide != null && (
          <>
            <div className="o-xs o-b6 o-mf" style={{ marginTop: 'var(--space-4)' }}>{S.am(ymLabel(hourlyYm))}</div>
            <div className="o-col" style={{ gap: 6, marginTop: 'var(--space-2)' }}>
              {([[S.alight, first.amAlight, 'var(--blue-300)'], [S.ride, first.amRide, 'var(--border)']] as const).map(([label, v, color]) => (
                <div key={label} className="o-row o-xs" style={{ gap: 'var(--space-2)' }}>
                  <span className="o-mf" style={{ width: 28 }}>{label}</span>
                  <span className="o-hbar"><span style={{ width: `${Math.round((v / amMax) * 100)}%`, background: color }} /></span>
                  <span className="o-b6 o-num" style={{ width: 52, textAlign: 'right' }}>{count(v)}</span>
                </div>
              ))}
            </div>
            {amLine && <p className="o-sm" style={{ marginTop: 'var(--space-2)' }}>{amLine[0]}<B>{amLine[1]}</B>{amLine[2]}</p>}
          </>
        )}
        {first.series.length >= 2 && (
          <div className="o-row o-between" style={{ gap: 'var(--space-3)', marginTop: 'var(--space-3)', paddingTop: 'var(--space-3)', borderTop: '1px solid var(--border)' }}>
            <span className="o-xs">{S.trend(first.series.length)}<br />{yoyText(first.yoy) && <b className="o-b7 o-sm">{yoyText(first.yoy)}</b>}</span>
            <Trend series={first.series} />
          </div>
        )}
      </div>
      {rest.map((s) => (
        <div key={s.name} className="o-card">
          {head(s)}
          <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>
            {[s.amRatio != null ? S.amShort(times(s.amRatio >= 1 ? s.amRatio : 1 / s.amRatio), s.amRatio >= 1) : null, yoyText(s.yoy)].filter(Boolean).join(' · ')}
          </p>
        </div>
      ))}
      {first.amAlight != null && <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>{S.hourlyNote}</p>}
      <SourceLine>{S.source}</SourceLine>
    </>
  );
}

/* ── 5. 주변 금융 지점 (12-6, 13-5): 개수 타일 4개, 구분 필터 칩, 목록 ── */
const FIN_ORDER: BranchKind[] = ['bank', 'securities', 'savings', 'coop'];
function Finance({ f, highlight, onHighlight }: { f: FinanceResponse | null; highlight: string | null; onHighlight: (id: string | null) => void }) {
  const F = A.finance;
  const [all, setAll] = useState(false);
  const [kind, setKind] = useState<BranchKind | null>(null);
  if (!f) return <Skel h={120} />;
  if (!f.available) return <><p className="o-sm o-mf">{F.unavailable}</p><SourceLine>{F.source(null)}</SourceLine></>;
  const list = kind ? f.branches.filter((b) => b.kind === kind) : f.branches;
  const rows = all ? list : list.slice(0, FINANCE.listTop);
  const topBrands = f.brands.slice(0, 7);
  const etc = f.brands.slice(7).reduce((s, b) => s + b.count, 0);
  const counts = f.counts ?? { bank: f.banks, securities: f.securities, savings: 0, coop: 0 };
  const near = f.nearest ?? { bank: f.nearestBankM, securities: f.nearestSecuritiesM, savings: null, coop: null };
  return (
    <>
      <div className="o-fin-tiles">
        {FIN_ORDER.map((k) => (
          <div key={k} className={`o-fin-card ${k}`}>
            <div className="o-row o-xs o-b6 o-nw" style={{ gap: 6 }}><Icon name="landmark" size={14} />{F.kinds[k]}</div>
            <div className="o-2xl o-b7 o-num" style={{ marginTop: 2 }}>{F.count(counts[k])}</div>
            <div className="o-xs">{near[k] != null ? F.nearest(distText(near[k]!)) : F.noneNear}</div>
          </div>
        ))}
      </div>
      {!f.branches.length ? <p className="o-sm o-mf" style={{ marginTop: 'var(--space-3)' }}>{F.empty}</p> : (
        <>
          <div className="o-row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 'var(--space-3)' }}>
            {topBrands.map((b) => <span key={`${b.kind}-${b.brand}`} className="o-brand">{b.brand} {b.count}</span>)}
            {etc > 0 && <span className="o-brand">{F.etc(etc)}</span>}
          </div>
          <div className="o-chips scroll" role="group" aria-label={F.filterAria} style={{ marginTop: 'var(--space-4)' }}>
            <Chip on={kind == null} onClick={() => setKind(null)}>{F.allKinds} {f.branches.length}</Chip>
            {FIN_ORDER.filter((k) => counts[k] > 0).map((k) => <Chip key={k} on={kind === k} onClick={() => setKind(kind === k ? null : k)}>{F.kinds[k]} {counts[k]}</Chip>)}
          </div>
          {!list.length ? <p className="o-sm o-mf" style={{ marginTop: 'var(--space-3)' }}>{F.emptyKind(F.kinds[kind!])}</p> : (
            <div style={{ marginTop: 'var(--space-2)' }}>
              <table className="o-table">
                <thead><tr>
                  <th scope="col" className="l" style={{ width: '58%' }}>{F.colName}</th>
                  <th scope="col" style={{ width: '23%' }}>{F.colKind}</th>
                  <th scope="col" style={{ width: '19%' }}>{F.colDist}</th>
                </tr></thead>
                <tbody>
                  {rows.map((b) => (
                    <tr key={b.id} className={highlight === b.id ? 'hl' : undefined}>
                      <td className="l clamp2" title={b.name}>
                        <span className="o-row" style={{ gap: 4 }}>
                          <button type="button" aria-pressed={highlight === b.id} onClick={() => onHighlight(highlight === b.id ? null : b.id)}>{b.name}</button>
                          {b.url && <a href={b.url} target="_blank" rel="noopener noreferrer" aria-label={`${b.name} ${F.kakao}`}><Icon name="external" size={14} /></a>}
                        </span>
                      </td>
                      <td className="o-nw">
                        <span className={`o-kind ${b.kind}`}>{F.kindShort[b.kind]}</span>
                        {b.composite && <span className="o-kind composite" style={{ marginLeft: 4 }}>{F.composite}</span>}
                      </td>
                      <td className="o-nw">{distText(b.distanceM)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!all && list.length > FINANCE.listTop && (
            <div style={{ marginTop: 'var(--space-1)' }}><button type="button" className="o-link" onClick={() => setAll(true)}>{F.all(list.length)}</button></div>
          )}
        </>
      )}
      <SourceLine>{F.source(f.fetchedAt ? mdText(f.fetchedAt.slice(0, 10)) : null)}</SourceLine>
    </>
  );
}
