'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchBrief, fetchListings, fetchTrades, fetchZones, type Bbox } from '../_lib/api';
import { BIZ_TYPE, FILTER_LABEL_TO_TYPE, MAP, STAGE_FILTERS } from '../_lib/constants';
import { FF_REDEV_LISTINGS } from '../_lib/flags';
import AlertModal from './AlertModal';
import BriefModal from './BriefModal';
import ListingAnalyzer from './ListingAnalyzer';
import MapChrome, { type StageFilter } from './MapChrome';
import RedevMap from './RedevMap';
import ZoneDetailPanel from './ZoneDetailPanel';
import ZoneListPanel, { type ZoneSortKey } from './ZoneListPanel';
import type { Zone, ZoneBrief, ZoneListing, ZoneTrade } from '../_lib/types';

/* ── 진행단계 버킷 (필터·정렬 공통) ────────────────────────────────────── */
function stageBucket(z: Zone): 'early' | 'mid' | 'late' {
  const labels = [...z.progress.completed.map((c) => c.stage), z.progress.current_status.label];
  if (labels.some((l) => l.includes('관리처분'))) return 'late';
  if (labels.some((l) =>
    l.includes('구역지정') || l.includes('관리계획고시') || l.includes('사업시행인가') || l.includes('사업계획승인')
  )) return 'mid';
  return 'early';
}
const BUCKET_RANK = { early: 0, mid: 1, late: 2 } as const;

export default function RedevApp() {
  /* 데이터 */
  const [zones, setZones] = useState<Zone[]>([]);
  const [loading, setLoading] = useState(true);
  const [tradesByZone, setTradesByZone] = useState<Record<string, ZoneTrade[]>>({});
  const [briefByZone, setBriefByZone] = useState<Record<string, ZoneBrief>>({});
  const [listingsByZone, setListingsByZone] = useState<Record<string, { items: ZoneListing[]; collected_at: string }>>({});

  /* 필터·정렬 */
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<ZoneSortKey>('price');
  const [selTypes, setSelTypes] = useState<string[]>([]);
  const [stageFilter, setStageFilter] = useState<StageFilter>(STAGE_FILTERS[0]);
  const [includeEst, setIncludeEst] = useState(true);
  const [openMenu, setOpenMenu] = useState<'type' | 'stage' | null>(null);

  /* 지도 */
  const [cad, setCad] = useState(false);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const mapApi = useRef<{
    zoomIn: () => void;
    zoomOut: () => void;
    panTo: (lat: number, lng: number, zoom?: number) => void;
  } | null>(null);
  const lastBbox = useRef<Bbox | null>(null);

  /* 선택·모달 */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [briefModal, setBriefModal] = useState(false);
  const [alertModal, setAlertModal] = useState(false);
  const [analyzerOpen, setAnalyzerOpen] = useState(false);

  /* mock 단계에서는 비회원 고정 — 인증 붙으면 세션에서 주입 */
  const isMember = false;

  /* ── 구역 로드 (bbox 재조회는 지도 idle 디바운스 400ms 후) ──────────── */
  const loadZones = useCallback((bbox: Bbox | null) => {
    fetchZones(bbox)
      .then((list) => { setZones(list); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const onBboxChange = useCallback((b: Bbox) => {
    lastBbox.current = b;
    // 검색 중에는 화면 밖 구역도 찾아야 하므로 bbox 를 걸지 않는다
    loadZones(q.trim() ? null : b);
  }, [loadZones, q]);

  const onMapReady = useCallback((api: NonNullable<typeof mapApi.current>) => { mapApi.current = api; }, []);

  /* 최초 1회 + 검색어 변화 시 재조회 (검색 중에는 전역, 아니면 보이는 영역) — 250ms 디바운스 */
  useEffect(() => {
    const t = setTimeout(() => loadZones(q.trim() ? null : lastBbox.current), 250);
    return () => clearTimeout(t);
  }, [q, loadZones]);

  /* ── 지도 도트용 실거래 프리페치 (구역별 캐시 재사용) ───────────────── */
  useEffect(() => {
    zones.forEach((z) => {
      if (tradesByZone[z.zone_id]) return;
      fetchTrades(z.zone_id)
        .then((list) => setTradesByZone((m) => ({ ...m, [z.zone_id]: list })))
        .catch(() => undefined);
    });
    // tradesByZone 를 의존성에 넣으면 매 갱신마다 재실행 — 구역 목록 변화만 트리거
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zones]);

  /* ── 선택 구역 상세 로드 ────────────────────────────────────────────── */
  useEffect(() => {
    if (!selectedId) return;
    if (!briefByZone[selectedId]) {
      fetchBrief(selectedId)
        .then((b) => setBriefByZone((m) => ({ ...m, [selectedId]: b })))
        .catch(() => undefined);
    }
    // FF_REDEV_LISTINGS off → 수집 API 호출 자체를 하지 않는다
    if (FF_REDEV_LISTINGS && !listingsByZone[selectedId]) {
      fetchListings(selectedId)
        .then((r) => setListingsByZone((m) => ({ ...m, [selectedId]: r })))
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  /* ── 가시 구역 계산 ─────────────────────────────────────────────────── */
  const visible = useMemo(() => {
    const types = selTypes
      .map((l) => FILTER_LABEL_TO_TYPE[l])
      .filter(Boolean);
    const typeFilterActive = selTypes.length > 0;

    return zones.filter((z) => {
      if (typeFilterActive && !types.includes(z.biz_type)) return false;
      if (!includeEst && z.boundary_kind === 'estimated') return false;
      const bucket = stageBucket(z);
      if (stageFilter === '초기' && bucket !== 'early') return false;
      if (stageFilter === '구역지정 이후' && bucket === 'early') return false;
      if (stageFilter === '관리처분 이후' && bucket !== 'late') return false;
      const term = q.trim();
      if (term && !(z.name + BIZ_TYPE[z.biz_type].label).includes(term)) return false;
      return true;
    });
  }, [zones, selTypes, includeEst, stageFilter, q]);

  const sorted = useMemo(() => {
    const list = [...visible];
    list.sort((a, b) => {
      if (sort === 'price') {
        return (a.list_meta.land_ppy_10k ?? Number.MAX_SAFE_INTEGER)
          - (b.list_meta.land_ppy_10k ?? Number.MAX_SAFE_INTEGER);
      }
      if (sort === 'recent') {
        return (b.list_meta.last_trade_date ?? '').localeCompare(a.list_meta.last_trade_date ?? '');
      }
      const rank = (z: Zone) => BUCKET_RANK[stageBucket(z)] * 100 + z.progress.completed.length;
      return rank(b) - rank(a);
    });
    return list;
  }, [visible, sort]);

  const selected = selectedId ? zones.find((z) => z.zone_id === selectedId) ?? null : null;
  const selBrief = selectedId ? briefByZone[selectedId] ?? null : null;
  const selListings = selectedId ? listingsByZone[selectedId] : undefined;

  const openZone = useCallback((id: string) => {
    setSelectedId(id);
    setAnalyzerOpen(false);
    // 화면 밖 구역(검색 결과)을 고르면 지도를 그 구역으로 옮긴다
    const z = zones.find((x) => x.zone_id === id);
    const b = lastBbox.current;
    if (z && mapApi.current) {
      const [lat, lng] = z.centroid;
      const outside = !b || lat < b.swLat || lat > b.neLat || lng < b.swLng || lng > b.neLng;
      if (outside) mapApi.current.panTo(lat, lng, MAP.zoom);
    }
  }, [zones]);

  const reset = useCallback(() => {
    setSelTypes([]); setStageFilter(STAGE_FILTERS[0]); setIncludeEst(true);
    setQ(''); setSort('price'); setOpenMenu(null);
  }, []);

  return (
    <div className="redev-root" style={{
      width: '100%', height: '100vh', display: 'flex', background: '#ffffff', overflow: 'hidden',
    }}>
      <ZoneListPanel
        zones={sorted}
        loading={loading}
        q={q} onQ={setQ}
        sort={sort} onSort={setSort}
        onHover={setHoverId}
        onSelect={openZone}
        onOpenAnalyzer={() => setAnalyzerOpen(true)}
      />

      <div style={{ position: 'relative', flex: 1, height: '100%', background: '#eef1f5', overflow: 'hidden' }}>
        <RedevMap
          zones={visible}
          tradesByZone={tradesByZone}
          hoverId={hoverId}
          cad={cad}
          loading={loading}
          onHover={setHoverId}
          onSelect={openZone}
          onBboxChange={onBboxChange}
          onReady={onMapReady}
        />

        <MapChrome
          selTypes={selTypes}
          onToggleType={(l) => setSelTypes((s) => (s.includes(l) ? s.filter((x) => x !== l) : [...s, l]))}
          onAllTypes={() => setSelTypes([])}
          stageFilter={stageFilter}
          onStageFilter={setStageFilter}
          includeEst={includeEst}
          onToggleEst={() => setIncludeEst((v) => !v)}
          openMenu={openMenu}
          onOpenMenu={setOpenMenu}
          onReset={reset}
          cad={cad}
          onCad={() => setCad((v) => !v)}
          onZoomIn={() => mapApi.current?.zoomIn()}
          onZoomOut={() => mapApi.current?.zoomOut()}
        />

        {selected && (
          <ZoneDetailPanel
            zone={selected}
            trades={tradesByZone[selected.zone_id]}
            brief={selBrief}
            listings={selListings?.items ?? []}
            collectedAt={selListings?.collected_at ?? null}
            loadingTrades={tradesByZone[selected.zone_id] === undefined}
            loadingBrief={selBrief === null}
            loadingListings={FF_REDEV_LISTINGS && selListings === undefined}
            isMember={isMember}
            onClose={() => setSelectedId(null)}
            onOpenBriefModal={() => setBriefModal(true)}
            onOpenAlert={() => setAlertModal(true)}
            onOpenAnalyzer={() => setAnalyzerOpen(true)}
          />
        )}
      </div>

      {briefModal && selected && selBrief && (
        <BriefModal zone={selected} brief={selBrief} onClose={() => setBriefModal(false)} />
      )}

      {alertModal && selected && (
        <AlertModal zoneName={selected.name} onClose={() => setAlertModal(false)} />
      )}

      {analyzerOpen && (
        <ListingAnalyzer
          isMember={isMember}
          onClose={() => setAnalyzerOpen(false)}
          onOpenZone={openZone}
          onAlert={(id) => { setSelectedId(id); setAnalyzerOpen(false); setAlertModal(true); }}
        />
      )}
    </div>
  );
}
