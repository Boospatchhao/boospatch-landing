'use client';
/* ==========================================================================
   오피스/건물 지도 — 화면 조립 (기획서 8-1, 8-2)
   · 1200 이상: 상단 바 56 + 왼쪽 패널 360 + 지도 + (건물 선택 시) 오른쪽 패널 420. 오른쪽 패널은 지도를 민다
   · 1200 미만: 지도 전체 화면 + 상단 검색과 칩 + 바텀시트 3단계
   · 지도 위치와 확대 단계, 필터, 선택한 건물은 모두 주소(URL)에 담는다. 뒤로 가기를 누르면 상세가 닫힌다
   ========================================================================== */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Logo from '@/components/Logo';
import { AREA_RULES, FINANCE, HOME, ZOOM, levelOf, type Level, type StationMarker } from '../_lib/constants';
import {
  buildingIdOf, buildingPath, filterCount, parseDisplay, parseFilter, parseView, serializeDisplay, serializeFilter, serializeView,
  type DisplayOpts, type OfficeFilter,
} from '../_lib/filters';
import { api, clearApiCache, type Bbox } from '../_lib/api';
import { useFavorites, useLocation, useWide } from '../_lib/hooks';
import { UI } from '../_lib/labels.ui';
import type { Branch } from '../_lib/finance';
import type { AreaItem, AreaSummary as Summary, BuildingDetail as Detail, ListRow, Pin, PopulationGrid, PopulationTrades, SearchItem } from '../_lib/types';
import type { DayType } from '../_lib/population';
import { CountPill, PopLegend, PopSelectCard, PopTimeCard, QuickFilter } from './mapbits';
import { Chip, TypeLegend } from './bits';
import BuildingDetail, { HeadActions, RentReportSheet } from './BuildingDetail';
import { Icon } from './icons';
import OfficeMap, { type MapHandle, type MapState, type PopSel } from './OfficeMap';
import { AreaSummary, BuildingList, FilterSheet, SearchBox, type ListState } from './panels';

type Snap = 'collapsed' | 'half' | 'full';
const COLLAPSED = 120, TOP_GAP = 68, PEEK = 344;
const EMPTY_LIST: ListState = { rows: [], nextCursor: null, loading: false, failed: false };

export default function OfficeApp({ initialPath }: { initialPath: string }) {
  const { pathname, params, navigate } = useLocation(initialPath);
  const wide = useWide();
  const { favs, toggle: toggleFav } = useFavorites();
  const mapRef = useRef<MapHandle>(null);

  const buildingId = buildingIdOf(pathname);
  const filter = useMemo(() => parseFilter(params), [params]);
  const display = useMemo(() => parseDisplay(params), [params]);
  const initialView = useRef(parseView(params) ?? HOME).current;
  const hadView = useRef(parseView(params) != null).current;

  const [ms, setMs] = useState<MapState | null>(null);
  const [areas, setAreas] = useState<AreaItem[]>([]);
  const [pins, setPins] = useState<Pin[]>([]);
  const [pinsTotal, setPinsTotal] = useState<number | null>(null);
  const [surveyInView, setSurveyInView] = useState(false);
  // 유동인구 레이어 (기획서 12-13): 요일 구분과 시각은 건물 상세 유동인구 블록도 따라간다
  const [popDt, setPopDt] = useState<DayType>(AREA_RULES.pop.daytype);
  const [popHour, setPopHour] = useState<number>(AREA_RULES.pop.hour);
  const [playing, setPlaying] = useState(false);
  const [popGrid, setPopGrid] = useState<PopulationGrid | null>(null);
  const [popTrades, setPopTrades] = useState<PopulationTrades | null>(null);
  const [popSel, setPopSel] = useState<PopSel | null>(null);
  const [tradeName, setTradeName] = useState<string | null>(null);   // "이 상권 건물만" 칩에 보일 이름
  const [summary, setSummary] = useState<Summary | null>(null);
  const [summaryFailed, setSummaryFailed] = useState(false);
  const [list, setList] = useState<ListState>(EMPTY_LIST);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailFailed, setDetailFailed] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [layerMenu, setLayerMenu] = useState(false);
  const [base, setBase] = useState<'normal' | 'satellite'>('normal');
  const [cadastral, setCadastral] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [snap, setSnap] = useState<Snap>(() => (display.pop ? 'collapsed' : 'half'));   // 유동인구로 들어오면 격자가 보이게 접어 둔다
  const [mFull, setMFull] = useState(false);          // 모바일: 건물 상세 전체 화면
  const [dragH, setDragH] = useState<number | null>(null);
  const [layerBranches, setLayerBranches] = useState<Branch[]>([]);     // 금융 지점 레이어 (지도 중심 기준)
  const [detailBranches, setDetailBranches] = useState<Branch[] | null>(null);   // 선택한 건물의 반경 500m
  const [hlBranch, setHlBranch] = useState<string | null>(null);
  const [stations, setStations] = useState<StationMarker[]>([]);
  const [vh, setVh] = useState(844);

  const level: Level = ms?.level ?? levelOf(initialView.zoom);
  const outside = summary?.outOfService === true;

  const showToast = useCallback((t: string) => { setToast(t); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2400); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { const f = () => setVh(window.innerHeight); f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);

  // ── 주소 쓰기 ──
  const write = useCallback((path: string, edit: (sp: URLSearchParams) => void, mode: 'push' | 'replace') => {
    const sp = new URLSearchParams(window.location.search);
    edit(sp);
    navigate(path, sp, mode);
  }, [navigate]);
  const setFilter = useCallback((f: OfficeFilter) => write(window.location.pathname, (sp) => { serializeFilter(f, sp); }, 'replace'), [write]);
  const setDisplay = useCallback((d: DisplayOpts) => write(window.location.pathname, (sp) => { serializeDisplay(d, sp); }, 'replace'), [write]);
  const openBuilding = useCallback((id: number | null) => {
    setReportOpen(false);
    write(buildingPath(id), () => {}, 'push');
  }, [write]);

  const onMapState = useCallback((s: MapState) => {
    setMs(s);
    write(window.location.pathname, (sp) => { serializeView(s.view, sp); }, 'replace');
  }, [write]);

  // ── 첫 진입: 위치 권한이 이미 있고 서울 안이면 현재 위치 ──
  useEffect(() => {
    if (hadView || buildingId != null || !navigator.geolocation || !navigator.permissions) return;
    let dead = false;
    navigator.permissions.query({ name: 'geolocation' }).then((st) => {
      if (st.state !== 'granted' || dead) return;
      navigator.geolocation.getCurrentPosition(async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        const s = await api.summary(lat, lng, 'parcel').catch(() => null);
        if (!dead && s && !s.outOfService) mapRef.current?.moveTo(lat, lng, ZOOM.dongToParcel);
      }, () => {}, { timeout: 4000 });
    }).catch(() => {});
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 말풍선 ──
  useEffect(() => {
    if (!ms || ms.level === 'parcel') return;
    const ac = new AbortController();
    api.areas(ms.level, ms.level === 'dong' ? ms.bbox : null, ac.signal).then((r) => setAreas(r.areas)).catch(() => {});
    return () => ac.abort();
  }, [ms, retry]);

  // ── 이 지역 요약 ──
  useEffect(() => {
    if (!ms) return;
    const ac = new AbortController();
    api.summary(ms.view.lat, ms.view.lng, ms.level, ac.signal)
      .then((s) => { setSummary(s); setSummaryFailed(false); })
      .catch(() => { if (!ac.signal.aborted) setSummaryFailed(true); });
    return () => ac.abort();
  }, [ms, retry]);

  // ── 핀 ──
  useEffect(() => {
    if (!ms || ms.level !== 'parcel' || !display.deals) { setPins([]); setPinsTotal(null); return; }
    const ac = new AbortController();
    api.pins(ms.bbox, filter, ms.view.zoom, ac.signal).then((r) => { setPins(r.pins); setPinsTotal(r.outOfService ? null : r.total); setSurveyInView(!!r.surveyInView); }).catch(() => {});
    return () => ac.abort();
  }, [ms, filter, display.deals, retry]);

  // ── 금융 지점 레이어: 필지 단계에서만. 지도 중심 기준으로 찾는다 (기획서 12-6) ──
  useEffect(() => {
    if (!ms || ms.level !== 'parcel' || !display.fin) { setLayerBranches([]); return; }
    const ac = new AbortController();
    api.financeAt(ms.view.lat, ms.view.lng, ac.signal)
      .then((r) => { setLayerBranches(r.available ? r.branches : []); if (!r.available) showToast(UI.area.finance.unavailable); })
      .catch(() => {});
    return () => ac.abort();
  }, [ms, display.fin, showToast]);
  // 지하철역 마커: 금융 지점 레이어(필지 단계) 또는 유동인구 레이어(동·필지 단계)를 켰을 때 (기획서 8-4, 12-13)
  const popOn = display.pop && level !== 'gu';
  useEffect(() => {
    if (!ms || !((display.fin && ms.level === 'parcel') || (display.pop && ms.level !== 'gu'))) { setStations([]); return; }
    const ac = new AbortController();
    api.stations(ms.bbox, ac.signal).then((r) => setStations(r.stations)).catch(() => {});
    return () => ac.abort();
  }, [ms, display.fin, display.pop]);

  // ── 유동인구 (캔버스 C-21): 상권 영역(동·필지 단계) + 상권 안 격자(필지 단계). 24시간 치를 한 번에 받는다 ──
  useEffect(() => {
    if (!ms || !display.pop || ms.level === 'gu') { setPopTrades(null); return; }
    const ac = new AbortController();
    api.populationTrades(ms.bbox, popDt, ac.signal).then(setPopTrades).catch(() => {});
    return () => ac.abort();
  }, [ms, display.pop, popDt]);
  useEffect(() => {
    if (!ms || !display.pop || ms.level !== 'parcel') { setPopGrid(null); return; }
    const ac = new AbortController();
    api.population(ms.bbox, popDt, ac.signal).then(setPopGrid).catch(() => {});
    return () => ac.abort();
  }, [ms, display.pop, popDt]);
  useEffect(() => { if (!display.pop) { setPopSel(null); setPlaying(false); } }, [display.pop]);
  // 재생: 1초에 1시간씩, 한 바퀴 돌고 멈춘다
  const playLeft = useRef(0);
  useEffect(() => {
    if (!playing) return;
    playLeft.current = 24;
    const t = setInterval(() => {
      playLeft.current -= 1;
      setPopHour((h) => (h + 1) % 24);
      if (playLeft.current <= 0) setPlaying(false);
    }, AREA_RULES.pop.playMs);
    return () => clearInterval(t);
  }, [playing]);
  const popMap = useMemo(() => (popOn ? { trades: popTrades, grid: popGrid, hour: popHour, sel: popSel } : null), [popOn, popTrades, popGrid, popHour, popSel]);
  // 이 상권 건물만 보기: 목록과 핀을 그 상권 안 건물로 제한하고, 건물이 보이게 그 상권으로 확대한다
  const onlyTrade = useCallback((code: string, name: string) => {
    setTradeName(name); setPopSel(null); setFilter({ ...filter, trade: code });
    const t = popTrades?.trades.find((x) => x.code === code);
    if (t && level !== 'parcel') mapRef.current?.moveTo(t.label[0], t.label[1], ZOOM.dongMax + 1);
  }, [filter, setFilter, popTrades, level]);
  const popCard = popOn && popSel ? (
    <PopSelectCard sel={popSel} trades={popTrades} grid={popGrid} dt={popDt} hour={popHour} sheet={!wide}
      onClose={() => setPopSel(null)} onOnly={onlyTrade} />
  ) : null;
  const togglePop = () => {
    if (!display.pop && level === 'gu') { showToast(UI.layer.popNeedZoom); return; }
    // 켜면 임대 조사 칩은 꺼진다 (지도가 복잡해져서)
    setDisplay({ ...display, pop: !display.pop, rent: display.pop ? display.rent : false });
    if (!display.pop && !wide && buildingId == null) setSnap('collapsed');   // 모바일: 격자가 보이게 시트를 접는다
  };
  const finOff = useMemo(() => display.finOff ?? [], [display.finOff]);
  const mapBranches = useMemo(() => {
    const out = [...(detailBranches ?? [])];
    for (const b of layerBranches) if (!out.some((x) => x.id === b.id)) out.push(b);
    return out.filter((b) => !finOff.includes(b.kind));   // 레이어 안 종류별 켜고 끄기 (13-5)
  }, [layerBranches, detailBranches, finOff]);
  const toggleFinKind = (k: string) => setDisplay({ ...display, finOff: finOff.includes(k) ? finOff.filter((x) => x !== k) : [...finOff, k] });
  const onBranches = useCallback((list: Branch[] | null) => { setDetailBranches(list); setHlBranch(null); }, []);
  const toggleFin = () => {
    if (!display.fin && level !== 'parcel') { showToast(UI.area.finance.layerNeedZoom); return; }
    setDisplay({ ...display, fin: !display.fin });
  };

  // ── 목록 (필지 단계) ──
  const listKey = ms && ms.level === 'parcel' ? ms.bbox : null;
  useEffect(() => {
    if (!listKey) { setList(EMPTY_LIST); return; }
    const ac = new AbortController();
    setList((s) => ({ ...s, loading: true, failed: false }));
    api.list(listKey, filter, null, ac.signal)
      .then((r) => setList({ rows: r.rows, nextCursor: r.nextCursor, loading: false, failed: false }))
      .catch(() => { if (!ac.signal.aborted) setList({ ...EMPTY_LIST, failed: true }); });
    return () => ac.abort();
  }, [listKey, filter, retry]);
  const listRef = useRef(list);
  listRef.current = list;
  const loadMore = useCallback((bbox: Bbox | null) => {
    const s = listRef.current;
    if (!bbox || !s.nextCursor || s.loading) return;
    setList({ ...s, loading: true });
    api.list(bbox, filter, s.nextCursor)
      .then((r) => setList((c) => ({ rows: [...c.rows, ...r.rows.filter((x) => !c.rows.some((y) => y.id === x.id))], nextCursor: r.nextCursor, loading: false, failed: false })))
      .catch(() => setList((c) => ({ ...c, loading: false })));
  }, [filter]);

  // ── 건물 상세. 고유 주소로 바로 들어오면 지도가 그 건물로 이동한 채 열린다 ──
  useEffect(() => {
    setDetail(null);
    setDetailFailed(false);
    setReportOpen(false);
    if (buildingId == null) { setMFull(false); return; }
    const ac = new AbortController();
    api.detail(buildingId, ac.signal).then((d) => setDetail(d)).catch(() => { if (!ac.signal.aborted) setDetailFailed(true); });
    return () => ac.abort();
  }, [buildingId, retry]);

  // 지도가 준비된 뒤에 건물로 옮긴다 (고유 주소로 바로 들어오면 상세가 지도보다 먼저 온다)
  const mapReady = ms != null;
  const movedFor = useRef<number | null>(null);
  useEffect(() => {
    if (!detail || !mapReady || movedFor.current === detail.id) return;
    movedFor.current = detail.id;
    // 모바일은 아래 시트가 지도를 가린다. 건물이 보이는 영역 가운데에 오도록 중심을 남쪽으로 내린다
    const mPerPx = (156_543.03 * Math.cos((detail.lat * Math.PI) / 180)) / 2 ** ZOOM.dongToParcel;
    const shiftLat = wide ? 0 : ((PEEK - 110) / 2) * mPerPx / 111_000;
    mapRef.current?.moveTo(detail.lat - shiftLat, detail.lng, ZOOM.dongToParcel);
  }, [detail, mapReady, wide]);
  useEffect(() => { if (buildingId == null) movedFor.current = null; }, [buildingId]);

  const selectedPin: Pin | null = useMemo(() => (detail ? {
    id: detail.id, jibun: detail.jibun, lat: detail.lat, lng: detail.lng, kind: detail.kind, amount: detail.lastDeal?.amount ?? null, ppy: detail.lastDeal?.landPpy ?? null,
    ym: detail.lastDeal?.ym ?? null, hasRent: detail.rent.state === 'own', polygon: detail.polygon,
  } : null), [detail]);

  // ── 동작 ──
  const onFav = useCallback((id: number) => { showToast(toggleFav(id) ? UI.fav.saved : UI.fav.removed); }, [toggleFav, showToast]);
  const onShare = useCallback(async () => {
    const url = `${window.location.origin}${buildingPath(buildingId)}`;
    try { await navigator.clipboard.writeText(url); showToast(UI.share.copied); } catch { showToast(UI.share.failed); }
  }, [buildingId, showToast]);
  const onPickArea = useCallback((a: AreaItem) => mapRef.current?.moveTo(a.lat, a.lng, a.level === 'gu' ? ZOOM.guToDong : ZOOM.dongToParcel), []);
  const onSearchPick = useCallback((it: SearchItem) => {
    if (it.buildingId != null) openBuilding(it.buildingId);
    else mapRef.current?.moveTo(it.lat, it.lng, ZOOM.dongToParcel);
    if (!wide) setSnap('collapsed');
  }, [openBuilding, wide]);
  const onLocate = useCallback(() => {
    if (!navigator.geolocation) { showToast(UI.map.locateDenied); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => mapRef.current?.moveTo(pos.coords.latitude, pos.coords.longitude, ZOOM.dongToParcel),
      () => showToast(UI.map.locateDenied), { timeout: 6000 },
    );
  }, [showToast]);
  const goHome = useCallback(() => mapRef.current?.moveTo(HOME.lat, HOME.lng, HOME.zoom), []);
  const doRetry = useCallback(() => { clearApiCache(); setRetry((n) => n + 1); }, []);
  const pickBase = (b: 'normal' | 'satellite') => { setBase(b); mapRef.current?.setBase(b); };
  const pickCadastral = () => { const on = !cadastral; setCadastral(on); mapRef.current?.setCadastral(on); };

  // ── 공통 조각 ──
  const nFilter = filterCount(filter);
  // 13-6: "임대 조사" 칩은 현장조사 데이터가 있는 동(필지 단계는 건물)이 지도 범위에 있을 때만
  const rentChip = level === 'parcel' ? surveyInView : areas.some((a) => a.level === level && a.surveyN > 0);
  const layerChips = (
    <>
      <Chip on={display.deals} onClick={() => setDisplay({ ...display, deals: !display.deals })}>{UI.layer.deals}</Chip>
      {rentChip && <Chip on={display.rent} onClick={() => setDisplay({ ...display, rent: !display.rent, pop: display.rent ? display.pop : false })}>{UI.layer.rent}</Chip>}
      <Chip on={display.pop} onClick={togglePop}>{UI.layer.pop}</Chip>
      <Chip on={display.fin} onClick={toggleFin}>{UI.area.layer}</Chip>
    </>
  );
  const unitSeg = (
    <span className="o-seg" role="group" aria-label={`${UI.unit.total} ${UI.unit.ppy}`}>
      <button type="button" aria-pressed={display.unit === 'total'} onClick={() => setDisplay({ ...display, unit: 'total' })}>{UI.unit.total}</button>
      <button type="button" aria-pressed={display.unit === 'ppy'} onClick={() => setDisplay({ ...display, unit: 'ppy' })}>{UI.unit.ppy}</button>
    </span>
  );
  const layerButton = (
    <div style={{ position: 'relative' }}>
      <button type="button" className={`o-icon-btn boxed${wide ? '' : ' s44'}`} aria-label={UI.map.layers} aria-expanded={layerMenu} onClick={() => setLayerMenu((v) => !v)}><Icon name="layers" /></button>
      {layerMenu && (
        <div className="o-menu" role="menu">
          <button type="button" role="menuitemradio" aria-checked={base === 'normal'} onClick={() => pickBase('normal')}>{UI.map.normal}{base === 'normal' && <Icon name="check" size={16} />}</button>
          <button type="button" role="menuitemradio" aria-checked={base === 'satellite'} onClick={() => pickBase('satellite')}>{UI.map.satellite}{base === 'satellite' && <Icon name="check" size={16} />}</button>
          <hr />
          <button type="button" role="menuitemcheckbox" aria-checked={cadastral} onClick={pickCadastral}>{UI.map.cadastral}{cadastral && <Icon name="check" size={16} />}</button>
        </div>
      )}
    </div>
  );
  const banner = outside && (
    <div className="o-banner o-sm" role="status">
      <span>{UI.outside.text}</span>
      <button type="button" className="o-link" onClick={goHome}>{UI.outside.back}</button>
    </div>
  );
  const listBody = outside
    ? <p className="o-sm o-mf" style={{ marginTop: wide ? 'var(--space-6)' : 'var(--space-3)' }}>{UI.outside.text}</p>
    : (
      <>
        <AreaSummary data={summary} failed={summaryFailed} onRetry={doRetry} />
        <div className="o-list" style={{ marginTop: wide ? 'var(--space-1)' : 'var(--space-3)' }}>
          <BuildingList level={level} state={display.deals ? list : EMPTY_LIST} favs={favs} filterOn={nFilter > 0}
            onOpen={(r: ListRow) => openBuilding(r.id)} onFav={onFav} onMore={() => loadMore(listKey)} onRetry={doRetry}
            onChangeFilter={() => setFilterOpen(true)} />
        </div>
      </>
    );
  const map = (
    <OfficeMap ref={mapRef} initial={initialView} areas={areas} pins={pins} level={level} unit={display.unit} showRent={display.rent}
      selectedId={buildingId} selectedPin={selectedPin} favs={favs} stations={stations}
      onState={onMapState} onPickArea={onPickArea} onPickPin={openBuilding}
      onUserMove={() => { setLayerMenu(false); if (!wide && buildingId == null) setSnap('collapsed'); }}
      branches={mapBranches} highlightBranch={hlBranch} onPickBranch={(id) => setHlBranch((cur) => (cur === id ? null : id))}
      radiusAt={detail && detailBranches ? { lat: detail.lat, lng: detail.lng, meters: FINANCE.radiusM } : null}
      pop={popMap} onPickPop={(sel) => { setPopSel(sel); if (sel && !wide) setSnap('collapsed'); }} />
  );
  // "이 상권 건물만 보기"로 건 조건. 누르면 지운다
  const tradeChip = filter.trade ? (
    <button type="button" className="o-chip" aria-pressed="true" aria-label={UI.area.pop.onlyClear} onClick={() => { setFilter({ ...filter, trade: null }); setTradeName(null); }}>
      <span>{UI.area.pop.onlyOn(UI.area.pop.tradeTitle(tradeName ?? popTrades?.trades.find((t) => t.code === filter.trade)?.name ?? '상권'))}<Icon name="x" size={14} /></span>
    </button>
  ) : null;
  const quick = level === 'parcel' && display.deals && !outside ? <QuickFilter value={filter} onChange={setFilter} onToast={showToast} /> : null;
  const countPill = level === 'parcel' && display.deals && !display.pop && !outside && pinsTotal != null ? <CountPill total={pinsTotal} filter={filter} /> : null;
  const timeCard = popOn && !outside ? (
    <PopTimeCard dt={popDt} hour={popHour} playing={playing} onDt={(d) => { setPopDt(d); }} onHour={(h) => { setPlaying(false); setPopHour(h); }}
      onPlay={() => setPlaying((v) => !v)} />
  ) : null;
  const detailProps = {
    detail, failed: detailFailed, fav: buildingId != null && favs.has(buildingId),
    onFav: () => buildingId != null && onFav(buildingId), onShare, onClose: () => openBuilding(null), onRetry: doRetry,
    onPickComp: (id: number) => openBuilding(id), onReport: () => setReportOpen(true), onToast: showToast,
    highlightBranch: hlBranch, onBranches, onHighlightBranch: setHlBranch,
    popTime: { dt: popDt, hour: popHour },
  };
  const report = reportOpen && detail && (
    <RentReportSheet buildingId={detail.id} jibun={detail.jibun} onClose={() => setReportOpen(false)}
      onDone={() => { setReportOpen(false); showToast(UI.report.done); }} onToast={showToast} />
  );
  const toastEl = toast && <div className="o-toast o-sm" role="status" aria-live="polite">{toast}</div>;

  // 모바일 접힘 높이: 지역 요약이 잘리지 않게 요약 상자의 실제 높이에 맞춘다 (손잡이 20 + 요약 + 아래 여백 12)
  const [sumH, setSumH] = useState(0);
  useEffect(() => {
    if (wide) return;
    const el = document.querySelector<HTMLElement>('.o-m-sheet .o-area-summary');
    if (!el) { setSumH(0); return; }
    const ro = new ResizeObserver(() => setSumH(el.offsetHeight));
    ro.observe(el);
    setSumH(el.offsetHeight);
    return () => ro.disconnect();
  }, [wide, summary, buildingId, outside, summaryFailed]);

  // ══ 데스크톱 ══
  if (wide) {
    return (
      <div className="office-root">
        <header className="o-topbar">
          <div className="o-row" style={{ gap: 'var(--space-3)' }}>
            <span className="o-logo"><Logo /></span>
            <span className="o-sm o-b6">{UI.menu}</span>
          </div>
        </header>
        <aside className="o-left" aria-label={UI.menu}>
          <div className="o-left-body">
            <div className="o-row"><SearchBox onPick={onSearchPick} /></div>
            <div className="o-row" style={{ gap: 'var(--space-2)' }}>
              <div className="o-chips scroll o-grow" style={{ margin: 0, padding: 0, minWidth: 0 }}>{layerChips}</div>
              <button type="button" className="o-filter-btn" style={{ flexShrink: 0 }} aria-expanded={filterOpen} onClick={() => setFilterOpen(true)}>
                <Icon name="filter" size={16} /><span className="o-sr">{UI.filter.button}</span>{nFilter > 0 && <span className="o-count">{nFilter}</span>}
              </button>
            </div>
            {tradeChip && <div className="o-row">{tradeChip}</div>}
            <div className="o-col o-grow" style={{ marginTop: 'var(--space-1)', minHeight: 0, flex: '1 1 0' }}>{listBody}</div>
          </div>
          {filterOpen && <FilterSheet value={filter} onChange={setFilter} onClose={() => setFilterOpen(false)} />}
        </aside>
        <main className={`o-map${buildingId != null ? ' with-right' : ''}${outside ? ' outside' : ''}`}>
          {map}
          {banner}
          <div className="o-map-tl o-row" style={{ gap: 'var(--space-2)' }}>{unitSeg}{quick}</div>
          {countPill && <div className="o-map-tc">{countPill}</div>}
          <div className="o-map-tr">{layerButton}</div>
          <div className="o-map-br">
            <button type="button" className="o-icon-btn boxed" aria-label={UI.map.locate} onClick={onLocate}><Icon name="locate" /></button>
            <div className="o-zoom">
              <button type="button" aria-label={UI.map.zoomIn} onClick={() => mapRef.current?.zoomBy(1)}><Icon name="plus" /></button>
              <button type="button" aria-label={UI.map.zoomOut} onClick={() => mapRef.current?.zoomBy(-1)}><Icon name="minus" /></button>
            </div>
          </div>
          {popOn && !outside ? <div className="o-map-bl"><PopLegend /></div>
            : level === 'parcel' && !outside && <div className="o-map-bl"><TypeLegend noDeal={(ms?.view.zoom ?? initialView.zoom) >= ZOOM.noDealPins} finance={display.fin} hidden={finOff} onToggle={toggleFinKind} /></div>}
          {timeCard && <div className="o-map-bc" style={{ marginLeft: 120 }}>{timeCard}</div>}
          {popCard && <div className="o-map-card">{popCard}</div>}
          {popOn && level === 'dong' && !outside && <div className="o-map-tc"><span className="o-count-pill">{UI.area.pop.zoomHint}</span></div>}
          {toastEl}
        </main>
        {buildingId != null && (
          <aside className="o-right" aria-label={detail?.jibun ?? UI.detail.lastDeal}>
            <div className="o-scroll"><BuildingDetail variant="panel" {...detailProps} /></div>
            {report}
          </aside>
        )}
      </div>
    );
  }

  // ══ 모바일·태블릿 (1200 미만) ══
  const collapsedH = Math.max(COLLAPSED, sumH ? 20 + sumH + 12 : 0);
  const fullH = Math.max(collapsedH, vh - TOP_GAP);
  // 유동인구 상권·격자를 고르면 접힘 영역이 선택 카드로 바뀐다 (카드가 다 보이는 높이)
  const popPeek = popCard && snap === 'collapsed' ? 300 : null;
  const snapH = buildingId != null ? PEEK : popPeek ?? (snap === 'collapsed' ? collapsedH : snap === 'half' ? Math.max(collapsedH, Math.round(vh / 2)) : fullH);
  const sheetH = dragH ?? snapH;
  const startDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const y0 = e.clientY, h0 = sheetH;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    let moved = false;
    const move = (ev: PointerEvent) => { if (Math.abs(ev.clientY - y0) > 4) moved = true; setDragH(Math.min(fullH, Math.max(72, h0 + (y0 - ev.clientY)))); };
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      const h = Math.min(fullH, Math.max(72, h0 + (y0 - ev.clientY)));
      setDragH(null);
      if (buildingId != null) {
        // 반 높이 시트를 위로 끌면 전체 화면, 아래로 끌면 닫힌다
        if (h > PEEK + 60 || !moved) setMFull(true);
        else if (h < PEEK - 100) openBuilding(null);
        return;
      }
      if (!moved) { setSnap((s) => (s === 'collapsed' ? 'half' : s === 'half' ? 'full' : 'collapsed')); return; }
      const opts: [Snap, number][] = [['collapsed', collapsedH], ['half', Math.round(vh / 2)], ['full', fullH]];
      setSnap(opts.reduce((a, b) => (Math.abs(b[1] - h) < Math.abs(a[1] - h) ? b : a))[0]);
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const sheetFull = buildingId == null && snap === 'full' && dragH == null;
  return (
    <div className="office-root m">
      <main className={`o-map${outside ? ' outside' : ''}`}>{map}</main>
      <div className="o-m-top">
        <div className="o-row" style={{ gap: 'var(--space-2)', padding: '0 var(--space-3)' }}>
          <SearchBox onPick={onSearchPick} />
          <button type="button" className="o-icon-btn boxed s44" style={{ position: 'relative' }} aria-label={UI.filter.button} aria-expanded={filterOpen} onClick={() => setFilterOpen(true)}>
            <Icon name="filter" />{nFilter > 0 && <span className="o-count corner">{nFilter}</span>}
          </button>
        </div>
        {!sheetFull && (
          <div className="o-chips scroll" style={{ margin: 'var(--space-1) 0 0', padding: '0 var(--space-3)', alignItems: 'center' }}>
            <span className="o-row" style={{ height: 44, flexShrink: 0 }}>{unitSeg}</span>
            {tradeChip}
            {quick}
            {quick && <span className="o-qsep" aria-hidden="true" />}
            {layerChips}
          </div>
        )}
        {!sheetFull && banner && <div style={{ marginTop: 'var(--space-1)' }}>{banner}</div>}
        {!sheetFull && <div style={{ position: 'absolute', right: 'var(--space-3)', top: outside ? 164 : 124 }}>{layerButton}</div>}
      </div>
      {!sheetFull && (
        <>
          <div style={{ position: 'absolute', right: 'var(--space-3)', bottom: sheetH + 12, zIndex: 15 }}>
            <button type="button" className="o-icon-btn boxed s44" aria-label={UI.map.locate} onClick={onLocate}><Icon name="locate" /></button>
          </div>
          {timeCard ? (
            <div className="o-col" style={{ position: 'absolute', left: 'var(--space-3)', right: 'var(--space-3)', bottom: sheetH + 12, zIndex: 15, gap: 'var(--space-2)', alignItems: 'center' }}>
              <PopLegend />{timeCard}
            </div>
          ) : level === 'parcel' && !outside && <div style={{ position: 'absolute', left: 'var(--space-3)', bottom: sheetH + 12, zIndex: 15 }}><TypeLegend noDeal={(ms?.view.zoom ?? initialView.zoom) >= ZOOM.noDealPins} finance={display.fin} hidden={finOff} onToggle={toggleFinKind} /></div>}
          {countPill && <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', top: outside ? 172 : 132, zIndex: 14, pointerEvents: 'none' }}>{countPill}</div>}
          {popOn && level === 'dong' && !outside && !popSel && <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', top: 132, zIndex: 14, pointerEvents: 'none', maxWidth: 'calc(100vw - 24px)' }}><span className="o-count-pill" style={{ whiteSpace: 'normal', height: 'auto', minHeight: 30, padding: '4px 12px', wordBreak: 'keep-all', textAlign: 'center' }}>{UI.area.pop.zoomHint}</span></div>}
        </>
      )}
      <div className={`o-m-sheet${dragH == null ? ' snap' : ''}`} style={{ height: `calc(${sheetH}px + env(safe-area-inset-bottom, 0px))` }}>
        <button type="button" className="o-m-grab" aria-label={buildingId != null ? UI.detail.lastDeal : UI.list.title} onPointerDown={startDrag}><span /></button>
        {buildingId != null
          ? <div style={{ overflow: 'hidden' }}><BuildingDetail variant="peek" {...detailProps} /></div>
          : popCard ? <div style={{ padding: '0 var(--space-4) var(--space-3)', overflow: 'auto' }}>{popCard}</div>
            : <div className="o-col" style={{ flex: '1 1 0', minHeight: 0, padding: '0 var(--space-4)' }}>{listBody}</div>}
      </div>
      {buildingId != null && mFull && (
        <div className="o-m-full" role="dialog" aria-label={detail?.jibun ?? UI.detail.lastDeal}>
          <div className="o-m-bar">
            <button type="button" className="o-icon-btn s44" aria-label={UI.back} onClick={() => setMFull(false)}><Icon name="back" /></button>
            <h1 className="o-base o-b7 o-grow">{detail?.jibunAddr.replace(/^서울특별시\s*/, '') ?? ''}</h1>
            <HeadActions fav={detailProps.fav} onFav={detailProps.onFav} onShare={onShare} />
          </div>
          <div className="o-scroll" style={{ flex: '1 1 0', minHeight: 0 }}><BuildingDetail variant="full" {...detailProps} /></div>
          {report}
        </div>
      )}
      {filterOpen && <div className="o-m-full"><FilterSheet value={filter} onChange={setFilter} onClose={() => setFilterOpen(false)} /></div>}
      {toastEl}
    </div>
  );
}
