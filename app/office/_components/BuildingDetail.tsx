'use client';
/* ==========================================================================
   건물 상세 (기획서 3-4) — 머리, 요약, 임대료, 수익률 계산, 매매, 건물 정보. 탭 없이 한 줄 스크롤.
   데이터가 없으면 숫자를 만들지 않는다: 거래 기록 없음 / 자료 없음 / 계산 전. 임대료는 공공 통계로 채운다 (13-6).
   종류별 색은 쓰지 않는다 (지도, 범례, 목록의 색 점에만 쓴다).
   ========================================================================== */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { YIELD_DEFAULT } from '../_lib/constants';
import { ageYears, distText, inputNumber, mdText, monthText, monthly, parseNumber, pct, ppy, pyText, range, rentPpy, won, yearMonthText, ymText } from '../_lib/format';
import { UI } from '../_lib/labels.ui';
import { api } from '../_lib/api';
import type { BuildingDetail as Detail, RentBlock as Rent } from '../_lib/types';
import { calcYield, yieldDefaults } from '../_lib/yield';
import type { Branch } from '../_lib/finance';
import AreaBlock, { typeSentence, useArea, type AreaState } from './AreaBlock';
import { DetailMedia, PeekMedia } from './media';
import { Chip, ErrorLine, EvidenceBadge, RangeSlider, Skel, SourceLine, StatTriple } from './bits';
import { DealMark, Icon } from './icons';

const EOK = 100_000_000, MAN = 10_000;

interface Props {
  detail: Detail | null;
  failed: boolean;
  variant: 'panel' | 'peek' | 'full';   // 데스크톱 패널 / 모바일 반 높이 시트 / 모바일 전체 화면
  fav: boolean;
  onFav: () => void;
  onShare: () => void;
  onClose: () => void;
  onRetry: () => void;
  onPickComp: (id: number) => void;
  onReport: () => void;
  onToast: (text: string) => void;
  highlightBranch: string | null;
  onBranches: (list: Branch[] | null) => void;
  onHighlightBranch: (id: string | null) => void;
  popTime: { dt: 'wd' | 'we'; hour: number };   // 유동인구 비교 기준 시각 (지도 레이어에서 바꾼 시각을 따라간다)
}

export default function BuildingDetail(p: Props) {
  const { detail: d, variant } = p;
  if (p.failed) return <div className="o-detail"><ErrorLine onRetry={p.onRetry} /></div>;
  if (!d) return <DetailSkeleton variant={variant} />;
  return <Loaded {...p} d={d} />;
}

function Loaded(p: Props & { d: Detail }) {
  const { d, variant } = p;
  const area = useArea(d.id);
  const summary = <Summary d={d} size={variant === 'panel' ? 'xl' : 'lg'} area={area} />;

  if (variant === 'peek') {
    return (
      <div style={{ padding: '0 var(--space-4) var(--space-4)' }}>
        <div className="o-row" style={{ gap: 'var(--space-3)', alignItems: 'flex-start' }}>
          <PeekMedia d={d} />
          <div className="o-grow">
            <h1 className="o-base o-b7">{d.jibunAddr.replace(/^서울특별시\s*/, '')}</h1>
            <p className="o-xs o-mf" style={{ marginTop: 2 }}>{subTitle(d)}</p>
            {photoCaption(d) && <p className="o-xs o-mf" style={{ marginTop: 2 }}>{photoCaption(d)}</p>}
          </div>
          <button type="button" className="o-icon-btn s44" style={{ margin: '-8px -8px 0 0' }} aria-label={UI.close} onClick={p.onClose}><Icon name="x" /></button>
        </div>
        <div style={{ marginTop: 'var(--space-3)' }}>{summary}</div>
      </div>
    );
  }
  return (
    <div className="o-detail">
      <section>
        {variant === 'panel' && (
          <div className="o-row o-between" style={{ alignItems: 'flex-start', gap: 'var(--space-2)' }}>
            <div style={{ minWidth: 0 }}>
              <h1 className="o-xl o-b7">{d.jibunAddr.replace(/^서울특별시\s*/, '')}</h1>
              <p className="o-sm o-mf" style={{ marginTop: 2 }}>{subTitle(d)}</p>
            </div>
            <div className="o-row" style={{ marginRight: -8 }}>
              <HeadActions {...p} />
              <button type="button" className="o-icon-btn" aria-label={UI.close} onClick={p.onClose}><Icon name="x" /></button>
            </div>
          </div>
        )}
        {variant === 'full' && <p className="o-sm o-mf">{subTitle(d)}</p>}
        <div style={{ marginTop: variant === 'panel' ? 'var(--space-4)' : 'var(--space-3)' }}>
          <DetailMedia d={d} photoCaption={photoCaption(d)} />
        </div>
        <div style={{ marginTop: 'var(--space-4)' }}>{summary}</div>
      </section>
      <hr className="o-hr" />
      <RentSection key={`rent-${d.id}`} d={d} onReport={p.onReport} onToast={p.onToast} />
      <hr className="o-hr" />
      <YieldCalculator key={`yield-${d.id}`} d={d} resultFirst={variant === 'full'} />
      <hr className="o-hr" />
      <AreaBlock buildingId={d.id} state={area} foldable={variant === 'full'} highlight={p.highlightBranch}
        onBranches={p.onBranches} onHighlight={p.onHighlightBranch} popTime={p.popTime} />
      <hr className="o-hr" />
      <DealsSection d={d} onPickComp={p.onPickComp} />
      <hr className="o-hr" />
      <InfoSection d={d} />
    </div>
  );
}

export function HeadActions(p: Pick<Props, 'fav' | 'onFav' | 'onShare'>) {
  return (
    <>
      <button type="button" className="o-icon-btn" aria-label={UI.fav.label} aria-pressed={p.fav} onClick={p.onFav}><Icon name="heart" filled={p.fav} /></button>
      <button type="button" className="o-icon-btn" aria-label={UI.share.label} onClick={p.onShare}><Icon name="share" /></button>
    </>
  );
}

/** 사진 아래 작은 글씨: "11월 28일 촬영" 또는 지도 서비스 화면이면 출처 표기 (13-2) */
const photoCaption = (d: Detail): string | null => {
  if (!d.photoUrl) return null;
  if (d.photoSource === 'map_service') return UI.detail.photoMap(d.photoSourceNote ?? null, d.photoDate ? mdText(d.photoDate) : null);
  return d.photoDate ? UI.detail.photoDate(mdText(d.photoDate) ?? '') : null;
};
const subTitle = (d: Detail) => [d.roadAddr?.replace(/^서울특별시\s*\S+구\s*/, '').replace(/\s*\(.*\)$/, ''), d.name].filter(Boolean).join(' · ') || d.dongName;

function surfaceYield(d: Detail): number | null {
  return calcYield(yieldDefaults(d.estimate?.value ?? null, d.rent.monthlyIncome)).surface;
}

/* ── 요약 숫자 3개 + 한 줄 요약 + 추정가 고지 ─────────────────────────── */
function Summary({ d, size, area }: { d: Detail; size: 'lg' | 'xl'; area: AreaState }) {
  const place = typeSentence(area.area);
  const [info, setInfo] = useState(false);
  const r = d.rent;
  // 13-6: 임대 수입이 나오면 근거와 상관없이 기본 문장 하나 ("지금 임대료로 계산하면 연 5.6%예요")
  const y = r.monthlyIncome != null ? pct(surfaceYield(d)) : null;
  const rentSub = r.state === 'none' ? undefined
    : r.monthlyIncome == null ? (r.state === 'public' ? UI.detail.rentSubNoArea : UI.detail.rentSubPartial)   // 공공 통계뿐인데 합계가 없으면 층 면적이 없는 건물 (대장 기준 건물)
    : r.state === 'public' ? UI.detail.rentSubPublic
    : r.state === 'nearby' ? UI.detail.rentSubNearby
      : UI.detail.rentSubSurvey(monthText(r.lastSurveyDate) ?? '');
  return (
    <>
      <StatTriple size={size} items={[
        { label: UI.detail.lastDeal, value: won(d.lastDeal?.amount), none: UI.none.deal,
          sub: d.lastDeal ? [ymText(d.lastDeal.ym), d.lastDeal.kind].filter(Boolean).join(' · ') : undefined },
        { label: <>{UI.detail.estimate}<button type="button" className="o-info-btn" aria-label={UI.detail.estimateInfo} aria-expanded={info} onClick={() => setInfo((v) => !v)}><Icon name="info" size={14} /></button></>,
          value: won(d.estimate?.value), none: d.deals.length ? UI.none.estimate : UI.none.estimateNoDeal,
          sub: d.estimate ? range(won(d.estimate.low), won(d.estimate.high)) : d.deals.length ? undefined : UI.detail.estimateNoDealSub },
        r.monthlyIncome == null && r.state === 'none' && d.rentDong
          ? { label: UI.detail.rentQuote, value: UI.summary.dongPublicValue(rentPpy(d.rentDong.ppy, 0) ?? ''), small: true,
              badge: <EvidenceBadge basis="nearby" />,
              sub: <>{UI.summary.dongPublicSource(d.rentDong)}{d.rentDong.distM != null && <><br />{UI.summary.regionDist(distText(d.rentDong.distM))}</>}</> }
          : { label: UI.detail.rentQuote, value: r.monthlyIncome != null ? `${UI.rent.month} ${monthly(r.monthlyIncome)}` : null, none: UI.none.rent, sub: rentSub },
      ]} />
      {info && <p className="o-xs o-note" style={{ marginTop: 'var(--space-2)' }}>{UI.deals.methodBody}</p>}
      {y && <p className="o-base" style={{ marginTop: 'var(--space-3)' }}>{UI.detail.lineYield(y)[0]}<b className="o-b7">{y}</b>{UI.detail.lineYield(y)[2]}</p>}
      {place && <p className="o-base" style={{ marginTop: 'var(--space-1)' }}>{place}</p>}
      <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>{UI.detail.estimateNotice}</p>
    </>
  );
}

/* ── 임대료 ───────────────────────────────────────────────────────────── */
/* 13-6: 빈 상태 문구와 조사 요청 버튼은 없다. 현장조사가 없으면 공공 통계로 채우고,
   그것도 없으면 층별 표 없이 '이 건물 임대료 알려주기' 버튼과 출처 줄만 */
const quarterText = (q: string) => (q.length >= 6 ? `${q.slice(0, 4)}년 ${Number(q.slice(4))}분기` : q);
function RentSection({ d, onReport }: { d: Detail; onReport: () => void; onToast: (t: string) => void }) {
  const r: Rent = d.rent;
  const R = UI.rent;
  const pub = r.publicSource;
  const source = pub ? (r.lastSurveyDate ? R.sourceSurveyPublic(quarterText(pub.quarter)) : R.sourcePublic(quarterText(pub.quarter)))
    : r.vacancyApplied ? R.sourceSurveyReb : R.sourceSurvey;
  if (r.state === 'none') {
    return (
      <section>
        <div className="o-sec-head"><h2 className="o-sm o-b7">{R.title}</h2></div>
        <div><button type="button" className="o-btn dark" onClick={onReport}>{R.report}</button></div>
        <SourceLine>{source}</SourceLine>
      </section>
    );
  }
  const evidence = [
    r.ownContractBands > 0 ? R.ownBands(r.ownContractBands) : null,
    r.nearbyContractN > 0 || r.nearbyAskingN > 0 ? R.nearby(r.nearbyContractN, r.nearbyAskingN) : null,
    r.lastSurveyDate ? R.lastSurvey(mdText(r.lastSurveyDate) ?? '') : null,
    r.lastSurveyMethod,
    pub ? R.publicNote(pub.region, pub.distM != null ? distText(pub.distM) : null) : null,
  ].filter(Boolean).join(' · ');
  return (
    <section>
      <div className="o-sec-head"><h2 className="o-sm o-b7">{R.title}</h2>
        {r.lastSurveyDate && <span className="o-xs o-mf o-nw">{R.surveyed(monthText(r.lastSurveyDate) ?? '')}</span>}</div>
      <table className="o-table">
        <thead><tr>
          <th scope="col" className="l" style={{ width: '24%' }}>{R.colFloor}</th>
          <th scope="col" style={{ width: '24%' }}>{R.colRent}</th>
          <th scope="col" style={{ width: '24%' }}>{R.colRange}</th>
          <th scope="col" style={{ width: '28%' }}>{R.colBasis}</th>
        </tr></thead>
        <tbody>
          {r.rows.map((row) => (
            <tr key={row.band} className={row.own ? 'own' : undefined}>
              <td className="l">{UI.band[row.band]}</td>
              <td><span className={`o-b7${row.stale ? ' o-mf' : ''}`}>{rentPpy(row.rentPpy)}</span></td>
              <td>{row.lo != null && row.hi != null && <span className="o-xs o-mf">{`${rentPpy(row.lo, 0)?.replace('만', '')}~${rentPpy(row.hi, 0)}`}</span>}</td>
              <td><EvidenceBadge basis={row.basis} stale={row.stale} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {evidence && <p className="o-xs o-mf" style={{ marginTop: 'var(--space-3)' }}>{evidence}</p>}
      {r.monthlyIncome != null && (
        <div style={{ marginTop: 'var(--space-5)' }}>
          <div className="o-xs o-mf">{R.income}</div>
          <div className="o-row" style={{ flexWrap: 'wrap', gap: 'var(--space-2)', marginTop: 2 }}>
            <span className="o-2xl o-b7 o-num">{R.month} {monthly(r.monthlyIncome)}</span>
            {r.vacancyApplied && <span className="o-sm o-num">· {R.vacancyApplied(pct((r.vacancy ?? 0) * 100) ?? '')}</span>}
          </div>
          <div className="o-row" style={{ gap: 'var(--space-1)', marginTop: 'var(--space-2)' }}>{r.bases.map((b) => <EvidenceBadge key={b} basis={b} />)}</div>
          <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>{r.vacancyApplied ? R.vacancyNote : R.vacancyMissing}</p>
        </div>
      )}
      <div style={{ marginTop: 'var(--space-4)' }}><button type="button" className="o-btn dark" onClick={onReport}>{R.report}</button></div>
      <SourceLine>{source}</SourceLine>
    </section>
  );
}

/* ── 수익률 계산 ──────────────────────────────────────────────────────── */
type YKey = 'price' | 'rent' | 'deposit' | 'ltv' | 'rate';
function YieldCalculator({ d, resultFirst }: { d: Detail; resultFirst: boolean }) {
  const uid = useId();
  const defaults = useMemo(() => {
    const y = yieldDefaults(d.estimate?.value ?? null, d.rent.monthlyIncome);
    return {
      price: inputNumber(y.price != null ? y.price / EOK : null, 1), rent: inputNumber(y.rent != null ? y.rent / MAN : null),
      deposit: inputNumber(y.deposit != null ? y.deposit / EOK : null, 2), ltv: String(y.ltvPct), rate: String(y.ratePct),
    } as Record<YKey, string>;
  }, [d]);
  const [v, setV] = useState(defaults);
  const set = (k: YKey, s: string) => setV((cur) => ({ ...cur, [k]: s }));
  const n = (k: YKey) => parseNumber(v[k]);
  const res = calcYield({
    price: n('price') != null ? n('price')! * EOK : null, rent: n('rent') != null ? n('rent')! * MAN : null,
    deposit: n('deposit') != null ? n('deposit')! * EOK : null, ltvPct: n('ltv'), ratePct: n('rate'),
  });
  const Y = UI.yield;
  const fields: { k: YKey; label: string; unit: string; placeholder?: string }[] = [
    { k: 'price', label: Y.price, unit: Y.eok }, { k: 'rent', label: Y.rent, unit: Y.man, placeholder: Y.custom },
    { k: 'deposit', label: Y.deposit, unit: Y.eok, placeholder: Y.custom }, { k: 'ltv', label: Y.ltv, unit: Y.pct }, { k: 'rate', label: Y.rate, unit: Y.pct },
  ];
  const field = (f: (typeof fields)[number]) => (
    <div key={f.k} className="o-field">
      <label htmlFor={`${uid}-${f.k}`} className="o-sm">{f.label}{v[f.k] !== defaults[f.k] && <span className="o-badge h20">{Y.custom}</span>}</label>
      <input id={`${uid}-${f.k}`} type="text" inputMode="decimal" className={`o-input right${v[f.k] !== '' && n(f.k) == null ? ' invalid' : ''}`}
        value={v[f.k]} placeholder={f.placeholder ?? ''} onChange={(e) => set(f.k, e.target.value)} />
      <span className="o-sm unit">{f.unit}</span>
    </div>
  );
  const inputs = (
    <div className="o-col" style={{ gap: 'var(--space-2)' }}>
      {fields.slice(0, 4).map(field)}
      <div>
        <RangeSlider min={0} max={YIELD_DEFAULT.ltvMaxPct} step={5} value={[Math.min(YIELD_DEFAULT.ltvMaxPct, Math.max(0, n('ltv') ?? 0))]}
          labels={[Y.ltv]} text={(x) => `${x}%`} onChange={(x) => set('ltv', String(x[0]))} />
        <div className="o-row o-between o-xs o-mf o-num"><span>0%</span><span>{YIELD_DEFAULT.ltvMaxPct}%</span></div>
      </div>
      {field(fields[4])}
    </div>
  );
  const result = (
    <>
      <StatTriple size={resultFirst ? 'lg' : 'xl'} items={[
        { label: Y.surface, value: pct(res.surface), none: UI.none.estimate, sub: Y.surfaceSub },
        { label: Y.equity, value: pct(res.equity), none: UI.none.estimate, sub: Y.equitySub },
        { label: Y.interest, value: monthly(res.monthlyInterest), none: UI.none.estimate, sub: res.loan != null ? Y.loan(won(res.loan) ?? '') : undefined },
      ]} />
      {res.negativeEquityYield && <p className="o-sm o-b7" style={{ marginTop: 'var(--space-2)' }} role="status">{Y.negative}</p>}
    </>
  );
  const source = d.rent.state === 'own' ? Y.sourceSurvey : d.rent.state === 'nearby' ? Y.sourceNearby : d.estimate ? Y.sourceEstimate : Y.sourceInput;
  return (
    <section>
      <div className="o-sec-head">
        <h2 className="o-sm o-b7">{Y.title}</h2>
        <button type="button" className="o-link xs" onClick={() => setV(defaults)}>{Y.reset}</button>
      </div>
      {resultFirst ? <>{result}<div style={{ marginTop: 'var(--space-4)' }}>{inputs}</div></> : <>{inputs}<div style={{ marginTop: 'var(--space-4)' }}>{result}</div></>}
      <p className="o-xs o-mf" style={{ marginTop: 'var(--space-3)' }}>{Y.disclaimer}</p>
      <SourceLine>{source}</SourceLine>
    </section>
  );
}

/* ── 매매: 실거래, 추정가, 주변 비교 거래 ──────────────────────────────── */
function DealsSection({ d, onPickComp }: { d: Detail; onPickComp: (id: number) => void }) {
  const [all, setAll] = useState(false);
  const [method, setMethod] = useState(false);
  const D = UI.deals;
  const rows = all ? d.deals : d.deals.slice(0, 5);
  const e = d.estimate;
  const bar = useMemo(() => {
    if (!e) return null;
    const span = Math.max(1, e.high - e.low), pad = span * 0.375;
    const lo = e.low - pad, hi = e.high + pad;
    const at = (x: number) => Math.min(100, Math.max(0, ((x - lo) / (hi - lo)) * 100));
    return { low: at(e.low), high: at(e.high), mid: at(e.value), deal: d.lastDeal ? at(d.lastDeal.amount) : null };
  }, [e, d.lastDeal]);
  return (
    <section>
      <div className="o-sec-head"><h2 className="o-sm o-b7">{D.title}</h2><span className="o-xs o-mf o-nw">{D.basis}</span></div>
      {!d.deals.length ? <p className="o-sm o-mf">{D.none}</p> : (
        <table className="o-table">
          <thead><tr>
            <th scope="col" className="l" style={{ width: '26%' }}>{D.colYm}</th>
            <th scope="col" style={{ width: '22%' }}>{D.colAmount}</th>
            <th scope="col" style={{ width: '28%' }}>{D.colPpy}</th>
            <th scope="col" style={{ width: '24%' }}>{D.colKind}</th>
          </tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const kind = r.cancelled ? D.cancelled : r.kind === '직거래' ? D.kindDirect : r.kind ? D.kindBroker : null;
              return (
                <tr key={`${r.date}-${i}`}>
                  <td className="l">{r.cancelled ? <s>{ymText(r.ym)}</s> : ymText(r.ym)}</td>
                  <td>{r.cancelled ? <s className="o-b7">{won(r.amount)}</s> : <span className="o-b7">{won(r.amount)}</span>}</td>
                  <td>{r.cancelled ? <s>{ppy(r.landPpy)}</s> : ppy(r.landPpy)}</td>
                  <td>{kind && <span className="o-badge">{kind}</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {d.deals.length > 5 && !all && <button type="button" className="o-link" style={{ marginTop: 'var(--space-1)' }} onClick={() => setAll(true)}>{D.more}</button>}

      {e && bar && (
        <>
          <h3 className="o-h3">{D.estimate}</h3>
          <div className="o-row" style={{ alignItems: 'baseline', gap: 'var(--space-2)' }}>
            <span className="o-3xl o-b7 o-num">{won(e.value)}</span>
            <span className="o-sm o-mf o-num">{range(won(e.low), won(e.high))}</span>
          </div>
          <div className="o-est-bar" aria-hidden="true">
            <div className="track" />
            <div className="fill" style={{ left: `${bar.low}%`, width: `${bar.high - bar.low}%` }} />
            <span className="mid" style={{ left: `calc(${bar.mid}% - 8px)` }} />
            {bar.deal != null && <span className="deal" style={{ left: `calc(${bar.deal}% - 6px)` }}><DealMark /></span>}
          </div>
          <div className="o-est-ticks o-xs o-mf o-num" aria-hidden="true">
            <span style={{ left: `${bar.low}%` }}>{won(e.low)}</span><span style={{ left: `${bar.high}%` }}>{won(e.high)}</span>
          </div>
          {d.lastDeal && (
            <div className="o-row o-xs o-num" style={{ gap: 6, marginTop: 'var(--space-2)' }}><DealMark /><span>{D.lastDeal} <b className="o-b7">{won(d.lastDeal.amount)}</b></span></div>
          )}
          <p className="o-sm o-num" style={{ marginTop: 'var(--space-3)' }}>
            {e.bldPart > 0
              ? <>{D.parts('', '')[0]}<b className="o-b7">{won(e.landPart)}</b>{D.parts('', '')[2]}<b className="o-b7">{won(e.bldPart)}</b></>
              : <>{D.partsLand('')[0]}<b className="o-b7">{won(e.landPart)}</b></>}
          </p>
          <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>{D.error(pct(e.errorRate * 100, 0) ?? '')}</p>
          <p className="o-xs o-note" style={{ marginTop: 'var(--space-2)' }}>{D.notice}</p>
          <div style={{ marginTop: 'var(--space-1)' }}>
            <button type="button" className="o-link" aria-expanded={method} onClick={() => setMethod((v) => !v)}>{D.method}</button>
            {method && <p className="o-xs o-mf">{D.methodBody}</p>}
          </div>
        </>
      )}

      {d.comps.length > 0 && (
        <>
          <h3 className="o-h3">{D.comps}</h3>
          <table className="o-table">
            <thead><tr>
              <th scope="col" className="l" style={{ width: '34%' }}>{D.colJibun}</th>
              <th scope="col" style={{ width: '16%' }}>{D.colDist}</th>
              <th scope="col" style={{ width: '26%' }}>{D.colLandPpy}</th>
              <th scope="col" style={{ width: '24%' }}>{D.colYm}</th>
            </tr></thead>
            <tbody>
              {d.comps.map((c) => (
                <tr key={c.id}>
                  <td className="l ell" title={c.jibun}><button type="button" onClick={() => onPickComp(c.id)}>{c.jibun}</button></td>
                  <td>{distText(c.distanceM)}</td><td>{ppy(c.landPpy)}</td><td>{ymText(c.ym)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <SourceLine>{D.source}</SourceLine>
    </section>
  );
}

/* ── 건물 정보 ────────────────────────────────────────────────────────── */
function InfoSection({ d }: { d: Detail }) {
  const i = d.info, I = UI.info;
  const isLand = d.kind === 'land';
  const road = i.roadClass ? [i.roadClass === 'main' ? I.roadMain : I.roadBack, i.roadSide].filter(Boolean).join(' · ') : null;
  const over = (v: number | null, limit: number | null) => v != null && limit != null && v > limit;
  const items: { k: string; v: React.ReactNode }[] = [
    { k: I.landArea, v: pyText(i.landArea) },
    ...(isLand ? [] : [{ k: I.totalArea, v: pyText(i.totalArea) }]),
    { k: I.zoning, v: i.zoning },
    { k: isLand ? I.jimok : I.mainUse, v: i.mainUse },
    ...(isLand ? [] : [
      { k: I.scale, v: I.scaleText(i.floorsUp, i.floorsDown) || null },
      { k: I.approved, v: i.approvedDate ? I.approvedText(yearMonthText(i.approvedDate) ?? '', ageYears(i.approvedDate)) : null },
      { k: I.bcr, v: i.bcr != null ? <>{pct(i.bcr)} {i.bcrLimit != null && I.limit(i.bcrLimit)}{over(i.bcr, i.bcrLimit) && <span className="o-badge warn">{I.over}</span>}</> : null },
      { k: I.far, v: i.far != null ? <>{pct(i.far)} {i.farLimit != null && I.limit(i.farLimit)}{over(i.far, i.farLimit) && <span className="o-badge warn">{I.over}</span>}</> : null },
      { k: I.parking, v: i.parking != null ? <>{i.parking > 0 ? I.count(i.parking) : I.noneCount}{i.violation && <span className="o-badge warn">{I.violation}</span>}</> : null },
      { k: I.elevator, v: i.elevators != null ? (i.elevators > 0 ? I.count(i.elevators) : I.noneCount) : null },
    ]),
    { k: I.road, v: road },
  ].filter((x) => x.v != null && x.v !== '');
  return (
    <section>
      <div className="o-sec-head">
        <h2 className="o-sm o-b7">{isLand ? I.landTitle : I.title}</h2>
        {!isLand && d.registerDate && <span className="o-xs o-mf o-nw">{I.register(mdText(d.registerDate) ?? '')}</span>}
      </div>
      <dl className="o-dl">
        {items.map((x) => <div key={x.k}><dt className="o-xs o-mf">{x.k}</dt><dd className="o-sm">{x.v}</dd></div>)}
      </dl>
      {d.tenants.length > 0 && (
        <>
          <h3 className="o-h3">{I.tenants}</h3>
          <table className="o-table h40">
            <thead><tr>
              <th scope="col" className="l" style={{ width: '20%' }}>{I.colFloor}</th>
              <th scope="col" className="l" style={{ width: '34%' }}>{I.colCategory}</th>
              <th scope="col" className="l" style={{ width: '46%' }}>{I.colName}</th>
            </tr></thead>
            <tbody>{d.tenants.map((t, k) => <tr key={k}><td className="l ell" title={t.floor}>{t.floor}</td><td className="l ell" title={t.category ?? ''}>{t.category}</td><td className="l ell" title={t.name ?? ''}>{t.name}</td></tr>)}</tbody>
          </table>
          <p className="o-xs o-mf" style={{ marginTop: 'var(--space-2)' }}>{I.tenantsNote}</p>
        </>
      )}
      <SourceLine>{isLand ? I.sourceLand : d.tenants.length ? I.sourceTenants : I.source}</SourceLine>
    </section>
  );
}

/* ── 로딩: Skeleton 만. 요약 숫자 3칸 + 표 3행, 로딩 문구 없음 ─────────── */
function DetailSkeleton({ variant }: { variant: Props['variant'] }) {
  return (
    <div className={variant === 'peek' ? undefined : 'o-detail'} style={variant === 'peek' ? { padding: '0 var(--space-4) var(--space-4)' } : undefined} aria-busy="true">
      <Skel w="60%" h={28} />
      <div style={{ marginTop: 'var(--space-4)' }} className="o-row"><div className="o-grow" style={{ display: 'flex', gap: 'var(--space-2)' }}><Skel h={84} /><Skel h={84} /><Skel h={84} /></div></div>
      {variant !== 'peek' && <div className="o-col" style={{ gap: 'var(--space-2)', marginTop: 'var(--space-8)' }}><Skel h={40} /><Skel h={40} /><Skel h={40} /></div>}
    </div>
  );
}

/* ── 임대료 알려주기 시트 (기획서 3-5) ─────────────────────────────────── */
export function RentReportSheet({ buildingId, jibun, onClose, onDone, onToast }: {
  buildingId: number; jibun: string; onClose: () => void; onDone: () => void; onToast: (t: string) => void;
}) {
  const uid = useId();
  // 화면 키보드가 올라오면 그 높이만큼 시트 아래를 띄워 제출 버튼이 키보드 위에 붙게 한다 (모바일 전체 화면 시트)
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => sheetRef.current?.style.setProperty('--kb', `${Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))}px`);
    fit();
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); };
  }, []);
  const [floor, setFloor] = useState<string | null>(null);
  const [f, setF] = useState({ deposit: '', rent: '', fee: '', when: '' });
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<string | null>(null);
  const R = UI.report;
  const num = (s: string) => parseNumber(s);
  const optOk = (s: string) => s.trim() === '' || (num(s) != null && num(s)! > 0);
  const whenOk = f.when.trim() === '' || /^(\d{2}|\d{4})\s*[년.\-/]\s*(1[0-2]|0?[1-9])\s*월?$/.test(f.when.trim());
  const rentOk = num(f.rent) != null && num(f.rent)! > 0;
  const valid = floor != null && rentOk && optOk(f.deposit) && optOk(f.fee) && whenOk;
  const send = async () => {
    if (!valid || busy) return;
    setBusy(true);
    const res = await api.rentReport(buildingId, {
      floor: floor!, rent: num(f.rent)!, deposit: f.deposit.trim() ? num(f.deposit) : null, fee: f.fee.trim() ? num(f.fee) : null,
      contractYm: f.when.trim() || null,
    }).catch(() => ({ ok: false, status: 0, body: {} as { field?: string } }));
    setBusy(false);
    if (res.ok) { onDone(); return; }
    if (res.status === 400 && res.body.field) setBad(res.body.field);
    else onToast(res.status === 429 ? R.tooMany : UI.error.text);
  };
  const input = (k: keyof typeof f, label: string, unit: string | null, placeholder: string, ok: boolean, apiField: string) => (
    <div className="o-col" style={{ gap: 6 }}>
      <label htmlFor={`${uid}-${k}`} className="o-xs o-b5 o-mf">{label}</label>
      <div style={{ position: 'relative' }}>
        <input id={`${uid}-${k}`} type="text" inputMode={unit ? 'decimal' : 'text'} className={`o-input h44${(f[k] !== '' && !ok) || bad === apiField ? ' invalid' : ''}`}
          style={unit ? { paddingRight: 44 } : undefined} value={f[k]} placeholder={placeholder}
          aria-invalid={(f[k] !== '' && !ok) || bad === apiField} onChange={(e) => { setBad(null); setF((c) => ({ ...c, [k]: e.target.value })); }} />
        {unit && <span className="o-sm o-mf o-row" style={{ position: 'absolute', right: 'var(--space-3)', top: 0, height: 44 }}>{unit}</span>}
      </div>
    </div>
  );
  return (
    <>
      <button type="button" className="o-dim" aria-label={UI.close} onClick={onClose} />
      <div className="o-bottom-sheet form" ref={sheetRef} role="dialog" aria-label={R.title(jibun)}>
        <div className="o-sheet-head">
          <h2 className="o-base o-b7">{R.title(jibun)}</h2>
          <button type="button" className="o-icon-btn s44" style={{ marginRight: -10 }} aria-label={UI.close} onClick={onClose}><Icon name="x" /></button>
        </div>
        <div className="o-col o-sheet-body" style={{ gap: 'var(--space-3)', marginTop: 'var(--space-2)' }}>
          <div className="o-col" style={{ gap: 6 }} role="group" aria-label={R.floor}>
            <span className="o-xs o-b5 o-mf">{R.floor}</span>
            <div className="o-chips">
              {(['B', '1', '2', '3+'] as const).map((b) => <Chip key={b} on={floor === b} onClick={() => { setBad(null); setFloor(b); }}>{UI.band[b]}</Chip>)}
            </div>
          </div>
          <div className="o-grid2">
            {input('deposit', R.deposit, UI.yield.eok, '', optOk(f.deposit), 'deposit')}
            {input('rent', R.rent, UI.yield.man, '', rentOk, 'rent')}
          </div>
          <div className="o-grid2">
            {input('fee', R.fee, UI.yield.man, '0', optOk(f.fee), 'fee')}
            {input('when', R.when, null, R.whenPlaceholder, whenOk, 'contractYm')}
          </div>
        </div>
        <div className="o-sheet-foot" style={{ marginTop: 'var(--space-5)' }}>
          <button type="button" className="o-btn primary big" disabled={!valid || busy} onClick={send}>{R.send}</button>
        </div>
      </div>
    </>
  );
}
