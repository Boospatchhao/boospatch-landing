'use client';
/* ==========================================================================
   지도 (기획서 3-1, 8-5) — 네이버 지도 JS v3, 기존 로더(app/redev/_lib/naverMap.ts)를 그대로 쓴다.
   · 구 말풍선 / 동 말풍선 / 건물 핀은 HTML 마커, 건물 영역은 폴리곤
   · 이동 중에는 조회하지 않고, 멈춘 뒤 300ms 에 한 번만 범위를 알린다
   · 핀과 말풍선은 button 이라 키보드로도 누를 수 있다 (지도 컨테이너에서 클릭을 한 번에 받는다)
   ========================================================================== */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { loadNaverMaps } from '@/app/redev/_lib/naverMap';
import { MAP, POLYGON_TOKENS, ZOOM, levelOf, type Kind, type Level } from '../_lib/constants';
import type { MapView } from '../_lib/filters';
import { ppy, rentPpy, won, ymPin, ymText } from '../_lib/format';
import { KIND_LABEL, KIND_SHORT, UI } from '../_lib/labels.ui';
import type { AreaItem, Pin, PopulationGrid, PopulationTrades } from '../_lib/types';
import { multipleOf, popLevel } from '../_lib/population';
import type { Branch } from '../_lib/finance';
import type { Bbox } from '../_lib/api';
import { HEART_SVG, LANDMARK_SVG, TRAIN_SVG } from './icons';
import { lineIconOnLight, lineToken, type StationMarker } from '../_lib/constants';

export interface MapState { view: MapView; bbox: Bbox; level: Level }
export interface MapHandle {
  moveTo: (lat: number, lng: number, zoom?: number) => void;
  zoomBy: (d: number) => void;
  setBase: (type: 'normal' | 'satellite') => void;
  setCadastral: (on: boolean) => void;
  relayout: () => void;
}
interface Props {
  initial: MapView;
  areas: AreaItem[];
  pins: Pin[];
  level: Level;
  unit: 'total' | 'ppy';
  showRent: boolean;
  selectedId: number | null;
  selectedPin: Pin | null;       // 선택한 건물이 조회 범위 밖이어도 핀과 영역을 그린다
  favs: Set<number>;
  stations: StationMarker[];     // 금융 지점 레이어를 켜면 지하철역도 보여준다
  onState: (s: MapState) => void;
  onPickArea: (a: AreaItem) => void;
  onPickPin: (id: number) => void;
  onUserMove: () => void;        // 사용자가 지도를 움직이기 시작함 (모바일 시트 접기)
  branches: Branch[];            // 금융 지점 (레이어를 켰거나, 선택한 건물의 주변 상권)
  radiusAt: { lat: number; lng: number; meters: number } | null;   // 선택한 건물의 반경 500m
  highlightBranch: string | null;
  onPickBranch: (id: string) => void;
  /** 유동인구 레이어 (캔버스 C-21). 동 단계는 상권 영역, 필지 단계는 옅은 상권 영역 + 상권 안 250m 격자.
      켜면 건물 영역 채움과 동 말풍선을 숨긴다 */
  pop: { trades: PopulationTrades | null; grid: PopulationGrid | null; hour: number; sel: PopSel | null } | null;
  onPickPop: (sel: PopSel | null) => void;
}
export type PopSel = { kind: 'trade'; code: string } | { kind: 'cell'; id: string };
type Mode = 'full' | 'small' | 'hidden';
const POP_TOKENS = ['--orange-100', '--orange-200', '--orange-300', '--orange-400', '--orange-600'];

interface PinObj {
  marker: any; polygon: any | null; sig: string; pin: Pin; mode: Mode; visible: boolean;
  box: { full: { w: number; h: number } | null; small: { w: number; h: number } | null };
}
const ringArea = (ring: [number, number][]) => Math.abs(ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
function inPoly(x: number, y: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

function areaHtml(a: AreaItem, showRent: boolean): string {
  const price = ppy(a.landPpy);
  if (a.level === 'gu') {
    return `<button type="button" class="o-bubble gu" data-area="${a.code}">
      <span class="o-xs o-mf o-nw">${esc(a.name)}</span>
      ${price ? `<span class="o-sm o-b7 o-num o-nw">${price}</span>` : `<span class="o-xs o-mf o-nw">${UI.none.deal}</span>`}</button>`;
  }
  const rent = showRent ? rentPpy(a.rent1fPpy, 0) : null;
  if (price && rent) {
    return `<button type="button" class="o-bubble dong" data-area="${a.code}">
      <span class="o-xs o-b6 o-nw">${esc(a.name)}</span>
      <span class="o-xs o-num o-nw">대지 <b class="o-b7">${price}</b> · 1층 <b class="o-b7">${rent}</b></span></button>`;
  }
  return `<button type="button" class="o-bubble dong" data-area="${a.code}">
    <span class="o-xs o-num o-nw"><b class="o-b6">${esc(a.name)}</b>${price ? ` · 대지 <b class="o-b7">${price}</b>` : ''}</span></button>`;
}

/** 건물 핀 (기획서 8-4): 2단 말풍선. 위 띠 = 종류 약어 · 거래연월, 아래 칸 = 금액. 꼬리 끝이 건물 중심.
    small: 기본 핀이 겹치면 한 줄 작은 핀 (종류 약어 + 금액, 거래연월 없음). 눌러도 선택된다 */
function pinHtml(p: Pin, o: { unit: 'total' | 'ppy'; sel: boolean; fav: boolean; rent: boolean; small: boolean }): string {
  // 실거래가 없는 건물: 가격 없이 종류만 적은 작은 핀. 선택하면 큰 핀에 '실거래 없음'
  if (p.amount == null) {
    const label = UI.area.finance.pinLabelNoDeal(p.jibun, KIND_LABEL[p.kind]);
    if (!o.sel) {
      return `<button type="button" class="o-pin-btn small" data-pin="${p.id}" aria-label="${esc(label)}" aria-pressed="false">
      <span class="o-pin-s nd ${p.kind}"><span class="k">${KIND_SHORT[p.kind]}</span><span class="tail" aria-hidden="true"></span></span></button>`;
    }
    return `<button type="button" class="o-pin-btn" data-pin="${p.id}" aria-label="${esc(label)}" aria-pressed="true">
    <span class="o-pin ${p.kind} sel"><span class="band">${KIND_SHORT[p.kind]}</span><span class="amt nd">${UI.area.finance.pinNoDeal}</span><span class="tail" aria-hidden="true"></span>${
      o.fav ? `<span class="fav">${HEART_SVG}</span>` : ''}</span></button>`;
  }
  const amount = o.unit === 'ppy' ? (ppy(p.ppy) ?? won(p.amount)) : won(p.amount);
  const label = UI.area.finance.pinLabel(p.jibun, KIND_LABEL[p.kind], ymText(p.ym) ?? '', amount ?? '');
  if (o.small) {
    return `<button type="button" class="o-pin-btn small" data-pin="${p.id}" aria-label="${esc(label)}" aria-pressed="false">
      <span class="o-pin-s ${p.kind}"><span class="k">${KIND_SHORT[p.kind]}</span><span class="a">${amount}</span><span class="tail" aria-hidden="true"></span></span></button>`;
  }
  return `<button type="button" class="o-pin-btn" data-pin="${p.id}" aria-label="${esc(label)}" aria-pressed="${o.sel}">
    <span class="o-pin ${p.kind}${o.sel ? ' sel' : ''}"><span class="band">${KIND_SHORT[p.kind]} · ${ymPin(p.ym) ?? ''}</span><span class="amt">${amount}</span><span class="tail" aria-hidden="true"></span>${
      o.rent ? '<span class="rent"></span>' : ''}${o.fav ? `<span class="fav">${HEART_SVG}</span>` : ''}</span></button>`;
}

/** 실거래 없는 건물의 작은 핀: 흰 바탕에 용도 줄임말만 (금액 없음). 금액 핀이나 다른 작은 핀과 겹치면 그리지 않는다 */
function ndHtml(p: Pin): string {
  return `<button type="button" class="o-pin-btn small" data-pin="${p.id}" aria-label="${esc(UI.area.finance.pinLabelNoDeal(p.jibun, KIND_LABEL[p.kind]))}" aria-pressed="false">
      <span class="o-pin-s nd ${p.kind}"><span class="k">${ndText(p)}</span><span class="tail" aria-hidden="true"></span></span></button>`;
}
/** 작은 핀 글자: 근생, 업무, 상가주택, 토지, 기타 (금액 핀의 줄임말과 같되 상가주택만 풀어 쓴다) */
const ndText = (p: Pin) => (p.kind === 'mixed' ? KIND_LABEL.mixed : KIND_SHORT[p.kind]);
const ND_H = 18, ND_TAIL = 4;
const ndWidth = (p: Pin) => ndText(p).length * 11 + 10;

/** 핀 상자 크기 추정 (아직 그려 본 적 없는 핀). 위 띠와 아래 칸 중 넓은 쪽 */
function estimateBox(p: Pin, unit: 'total' | 'ppy', mode: 'full' | 'small', sel: boolean): { w: number; h: number } {
  if (p.amount == null) return sel ? { w: 84, h: 26 + 16 + 2 } : { w: 38, h: 22 };
  const amount = (unit === 'ppy' ? (ppy(p.ppy) ?? won(p.amount)) : won(p.amount)) ?? '';
  // 실제보다 조금 크게 잡는다 (작게 잡으면 겹친다)
  if (mode === 'small') return { w: 42 + amount.length * 9, h: 22 };
  const band = `${KIND_SHORT[p.kind]} · ${ymPin(p.ym) ?? ''}`;
  return { w: Math.max(band.length * 7.5 + 16, amount.length * (sel ? 11 : 10) + 20), h: (sel ? 26 : 22) + 16 + 2 };
}
/** 겹친 금액 핀 묶음: "2건 · 최고 1,850억" (2026-12-09 오후 대표 지시). 누르면 확대한다 */
function clusterHtml(n: number, key: string, top: string): string {
  return `<button type="button" class="o-cluster-btn" data-cluster="${key}" aria-label="${esc(UI.quick.cluster(n))}"><span class="o-cluster"><span class="n">${esc(UI.quick.clusterTop(n, top))}</span></span></button>`;
}
const clusterHalf = (n: number, top: string) => ({ w: (UI.quick.clusterTop(n, top).length * 8.5 + 22) / 2, h: 14 });

/** 지하철역: 호선 색 원 + 역 이름. 건물 핀과 겹치면 이름을 숨기고 원만 (기획서 13-7) */
function stationHtml(s: StationMarker, iconOnly: boolean): string {
  const t = lineToken(s.lines);
  return `<span class="o-station${iconOnly ? ' icon' : ''}" role="img" aria-label="${esc(s.name)}"><span class="ring" style="background:var(${t});color:var(${lineIconOnLight(t) ? '--foreground' : '--background'})">${TRAIN_SVG}</span>${iconOnly ? '' : esc(s.name)}</span>`;
}
/** 금융 지점 칩 (기획서 13-4). small: 건물 핀과 겹쳐 아이콘만 있는 원, group: 서로 겹쳐 "금융 N곳" 묶음 칩 (누르면 확대) */
function finHtml(b: Branch, o: { hl: boolean; small: boolean; group: number; at: any }): string {
  if (o.group) {
    const key = `${o.at.lat().toFixed(6)},${o.at.lng().toFixed(6)}`;
    const label = UI.area.finance.groupChip(o.group);
    return `<button type="button" class="o-pin-btn o-fin-pin-btn" data-cluster="${key}" aria-label="${esc(UI.area.finance.groupAria(o.group))}">
      <span class="o-fin-pin group${o.small ? ' small' : ''}">${LANDMARK_SVG}${o.small ? '' : esc(label)}</span></button>`;
  }
  return `<button type="button" class="o-pin-btn o-fin-pin-btn" data-branch="${esc(b.id)}" aria-label="${esc(b.name)}" aria-pressed="${o.hl}">
    <span class="o-fin-pin ${b.kind}${o.hl ? ' hl' : ''}${o.small ? ' small' : ''}">${LANDMARK_SVG}${o.small ? '' : esc(b.brand)}</span></button>`;
}

const OfficeMap = forwardRef<MapHandle, Props>(function OfficeMap(props, ref) {
  const { initial, areas, pins, level, unit, showRent, selectedId, selectedPin, favs } = props;
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const cad = useRef<any>(null);
  const cb = useRef(props);
  cb.current = props;
  const areaMarkers = useRef(new Map<string, { marker: any; sig: string }>());
  const pinObjs = useRef(new Map<number, PinObj>());
  const clusterObjs = useRef<any[]>([]);
  const ndPins = useRef<Pin[]>([]);
  const ndObjs = useRef(new Map<number, { marker: any; sig: string }>());
  const cellObjs = useRef(new Map<string, { polygon: any; sig: string; poly: [number, number][] }>());
  const tradeObjs = useRef(new Map<string, { polygon: any; sig: string }>());
  const tradeLabels = useRef<any[]>([]);
  const stationObjs = useRef(new Map<string, { marker: any; s: StationMarker; sig: string }>());
  const layoutRef = useRef<() => void>(() => {});
  const finObjs = useRef(new Map<string, { marker: any; b: Branch; sig: string; visible: boolean }>());
  const radiusObj = useRef<{ circle: any; label: any } | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [zoomV, setZoomV] = useState(0);   // 확대가 바뀌면 구 말풍선 자리를 다시 잡는다

  // ── 지도 만들기 (한 번) ──
  useEffect(() => {
    let dead = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const listeners: any[] = [];
    loadNaverMaps().then(() => {
      if (dead || !el.current) return;
      const nm = window.naver.maps;
      const m = new nm.Map(el.current, {
        center: new nm.LatLng(initial.lat, initial.lng), zoom: initial.zoom, minZoom: ZOOM.min, maxZoom: ZOOM.max,
        scaleControl: false, mapDataControl: false, zoomControl: false, mapTypeControl: false, logoControl: true,
      });
      map.current = m;
      const emit = () => {
        const b = m.getBounds(), c = m.getCenter(), z = m.getZoom();
        cb.current.onState({
          view: { lat: c.lat(), lng: c.lng(), zoom: z },
          bbox: { swLat: b.getSW().lat(), swLng: b.getSW().lng(), neLat: b.getNE().lat(), neLng: b.getNE().lng() },
          level: levelOf(z),
        });
      };
      listeners.push(nm.Event.addListener(m, 'idle', () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(emit, MAP.idleDebounceMs);
        layoutRef.current();   // 확대 단계가 바뀌면 겹침을 다시 본다
        setZoomV(m.getZoom());
      }));
      listeners.push(nm.Event.addListener(m, 'dragstart', () => cb.current.onUserMove()));
      listeners.push(nm.Event.addListener(m, 'pinch', () => cb.current.onUserMove()));
      timer = setTimeout(emit, MAP.idleDebounceMs);   // 화면이 다 붙은 뒤에 첫 범위를 알린다
      setReady(true);
    }).catch(() => { if (!dead) setFailed(true); });

    const node = el.current;
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onClick = (e: MouseEvent) => {
      let t = (e.target as HTMLElement).closest?.('[data-pin],[data-area],[data-branch],[data-cluster],[data-trade]') as HTMLElement | null;
      // 누르는 영역(44×44)끼리 겹치면 맨 위 것이 아니라, 누른 지점에서 눈에 보이는 핀 중심이 가장 가까운 것을 고른다
      if (t && node && (t.dataset.pin || t.dataset.cluster)) {
        let best = t, bestD = Infinity;
        for (const c of node.querySelectorAll<HTMLElement>('[data-pin],[data-cluster]')) {
          const hit = c.getBoundingClientRect();
          if (e.clientX < hit.left || e.clientX > hit.right || e.clientY < hit.top || e.clientY > hit.bottom) continue;
          const box = (c.querySelector('.o-pin, .o-pin-s, .o-cluster') ?? c).getBoundingClientRect();
          if (!box.width) continue;
          const d = Math.hypot(e.clientX - (box.left + box.width / 2), e.clientY - (box.top + box.height / 2));
          if (d < bestD) { bestD = d; best = c; }
        }
        t = best;
      }
      if (!t) {
        // 유동인구 격자: 지도를 끌지 않고 누른 곳의 격자를 고른다
        // 유동인구: 필지 단계는 격자 먼저, 아니면 누른 곳을 감싼 가장 작은 상권
        const pop = cb.current.pop, m = map.current;
        if (!pop || !m || !node || (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6)) return;
        const r = node.getBoundingClientRect();
        const c = m.getProjection().fromOffsetToCoord(new window.naver.maps.Point(e.clientX - r.left, e.clientY - r.top));
        const x = c.lng(), y = c.lat();
        const cell = cb.current.level === 'parcel' ? pop.grid?.cells.find((g) => inPoly(x, y, g.poly)) : undefined;
        if (cell) { cb.current.onPickPop(pop.sel?.kind === 'cell' && pop.sel.id === cell.id ? null : { kind: 'cell', id: cell.id }); return; }
        const trade = (pop.trades?.trades ?? []).filter((t) => t.mult.some((v) => v != null) && t.poly.some((ring) => inPoly(x, y, ring)))
          .sort((a, b) => ringArea(a.poly[0]) - ringArea(b.poly[0]))[0];
        cb.current.onPickPop(trade && !(pop.sel?.kind === 'trade' && pop.sel.code === trade.code) ? { kind: 'trade', code: trade.code } : null);
        return;
      }
      if (t.dataset.trade) { cb.current.onPickPop({ kind: 'trade', code: t.dataset.trade }); return; }
      if (t.dataset.cluster) {
        const [lat, lng] = t.dataset.cluster.split(',').map(Number);
        const m = map.current;
        if (m) m.morph(new window.naver.maps.LatLng(lat, lng), Math.min(ZOOM.max, m.getZoom() + 2));
        return;
      }
      if (t.dataset.branch) cb.current.onPickBranch(t.dataset.branch);
      else if (t.dataset.pin) cb.current.onPickPin(Number(t.dataset.pin));
      else {
        const a = cb.current.areas.find((x) => x.code === t.dataset.area);
        if (a) cb.current.onPickArea(a);
      }
    };
    node?.addEventListener('click', onClick);
    node?.addEventListener('pointerdown', onDown);
    return () => {
      dead = true;
      if (timer) clearTimeout(timer);
      node?.removeEventListener('click', onClick);
      node?.removeEventListener('pointerdown', onDown);
      const nm = window.naver?.maps;
      if (nm) listeners.forEach((l) => nm.Event.removeListener(l));
      map.current?.destroy?.();
      map.current = null;
    };
    // 지도는 한 번만 만든다. 이후 위치는 moveTo 로 옮긴다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useImperativeHandle(ref, () => ({
    moveTo(lat, lng, zoom) {
      const m = map.current; if (!m) return;
      const nm = window.naver.maps;
      if (zoom != null && zoom !== m.getZoom()) m.morph(new nm.LatLng(lat, lng), zoom);
      else m.panTo(new nm.LatLng(lat, lng));
    },
    zoomBy(d) { const m = map.current; if (m) m.setZoom(Math.min(ZOOM.max, Math.max(ZOOM.min, m.getZoom() + d)), true); },
    setBase(type) { const m = map.current; if (m) m.setMapTypeId(type === 'satellite' ? window.naver.maps.MapTypeId.HYBRID : window.naver.maps.MapTypeId.NORMAL); },
    setCadastral(on) {
      const m = map.current; if (!m) return;
      if (!cad.current) cad.current = new window.naver.maps.CadastralLayer();
      cad.current.setMap(on ? m : null);
    },
    relayout() { const m = map.current; if (m && el.current) m.setSize(new window.naver.maps.Size(el.current.clientWidth, el.current.clientHeight)); },
  }), []);

  // 패널이 열리고 닫히면 지도 크기가 바뀐다
  useEffect(() => {
    if (!ready || !el.current) return;
    const ro = new ResizeObserver(() => {
      const m = map.current;
      if (m && el.current) m.setSize(new window.naver.maps.Size(el.current.clientWidth, el.current.clientHeight));
    });
    ro.observe(el.current);
    return () => ro.disconnect();
  }, [ready]);

  // ── 구·동 말풍선 (유동인구를 켜면 동 말풍선은 숨긴다) ──
  const popOn = props.pop != null;
  useEffect(() => {
    if (!ready) return;
    const nm = window.naver.maps, have = areaMarkers.current;
    const want = level === 'parcel' || (popOn && level === 'dong') ? [] : areas.filter((a) => a.level === level);
    const keep = new Set(want.map((a) => a.code));
    for (const [code, o] of have) if (!keep.has(code)) { o.marker.setMap(null); have.delete(code); }
    // 구 단계: 말풍선끼리 겹치면 숫자가 가려진다. 겹친 쌍을 조금씩 밀어내 자리를 잡는다 (최대 44px)
    const shift = new Map<string, { x: number; y: number }>();
    if (level === 'gu' && map.current && want.length > 1) {
      const proj = map.current.getProjection();
      const W = showRent ? 96 : 88, H = 54;
      const pts = want.map((a) => { const o = proj.fromCoordToOffset(new nm.LatLng(a.lat, a.lng)); return { code: a.code, ox: o.x, oy: o.y, x: o.x, y: o.y }; });
      for (let it = 0; it < 40; it++) {
        let moved = false;
        for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
          const p = pts[i]!, q = pts[j]!;
          const dx = q.x - p.x, dy = q.y - p.y, ox = W - Math.abs(dx), oy = H - Math.abs(dy);
          if (ox <= 0 || oy <= 0) continue;
          moved = true;
          if (ox / W < oy / H) { const d = (ox / 2 + 0.5) * (dx >= 0 ? 1 : -1); p.x -= d; q.x += d; }
          else { const d = (oy / 2 + 0.5) * (dy >= 0 ? 1 : -1); p.y -= d; q.y += d; }
        }
        for (const p of pts) { p.x = Math.max(p.ox - 44, Math.min(p.ox + 44, p.x)); p.y = Math.max(p.oy - 44, Math.min(p.oy + 44, p.y)); }
        if (!moved) break;
      }
      for (const p of pts) shift.set(p.code, { x: Math.round(p.x - p.ox), y: Math.round(p.y - p.oy) });
    }
    for (const a of want) {
      const html = areaHtml(a, showRent);
      const sh = shift.get(a.code) ?? { x: 0, y: 0 };
      const sig = `${html}|${sh.x},${sh.y}`, anchor = new nm.Point(-sh.x, -sh.y);
      const cur = have.get(a.code);
      if (cur) { if (cur.sig !== sig) { cur.marker.setIcon({ content: html, anchor }); cur.sig = sig; } continue; }
      have.set(a.code, {
        sig,
        marker: new nm.Marker({ map: map.current, position: new nm.LatLng(a.lat, a.lng), icon: { content: html, anchor }, clickable: false }),
      });
    }
  }, [ready, areas, level, showRent, popOn, zoomV]);

  // ── 건물 핀과 건물 영역 ──
  // 그리는 순서: 유동인구 격자 < 건물 영역 < 금융 지점·지하철역 < 작은 핀 < 기본 핀(최근 거래가 위) < 묶음 핀 < 선택한 핀
  const zOf = (p: Pin, mode: Mode, sel: boolean) => (sel ? 3_000_000 : p.ym == null ? 500_000 : mode === 'small' ? 600_000 + p.ym : 1_000_000 + p.ym);   // 실거래 없는 핀은 가격 핀 아래
  const draw = (o: PinObj, sel: boolean) => {
    const mode: Mode = sel ? 'full' : o.mode;
    if (mode === 'hidden') { if (o.visible) { o.marker.setVisible(false); o.visible = false; } return; }
    if (!o.visible) { o.marker.setVisible(true); o.visible = true; }
    const html = pinHtml(o.pin, { unit, sel, fav: favs.has(o.pin.id), rent: showRent && o.pin.hasRent, small: mode === 'small' });
    if (html === o.sig) return;
    o.marker.setIcon({ content: html, anchor: new window.naver.maps.Point(0, 0) });
    o.marker.setZIndex(zOf(o.pin, mode, sel));
    o.sig = html;
  };
  /** 겹칠 때 3단계 (기획서 8-4, 13-4, 13-7): 최근 거래부터 자리를 잡는다. 기본 핀 → 작은 핀 → 묶음 핀. 점으로 줄이지 않는다.
      묶음 핀, 지하철역 마커, 금융 지점 칩도 같은 판정에 넣는다. 건물 핀이 이기고 역은 이름을 숨기고, 금융 칩은 아이콘 원으로 줄어든다 */
  const layout = () => {
    const m = map.current, have = pinObjs.current;
    for (const c of clusterObjs.current) c.setMap(null);
    clusterObjs.current = [];
    if (!m) return;
    const nm = window.naver.maps;
    const proj = m.getProjection();
    type Box = { x0: number; x1: number; y0: number; y1: number };
    type Placed = { r: Box; o: PinObj | null; dead?: boolean };
    const placed: Placed[] = [];
    const overlap = (r: Box, q: Box) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0;
    // 겹침 판정은 96px 칸으로 나눠 가까운 것만 본다 (대장 건물까지 한 화면에 핀이 수백 개라 전부 견주면 느리다)
    const CELL = 96;
    const grid = new Map<string, Placed[]>();
    const cellsOf = (r: Box) => {
      const ks: string[] = [];
      for (let x = Math.floor(r.x0 / CELL); x <= Math.floor(r.x1 / CELL); x++) for (let y = Math.floor(r.y0 / CELL); y <= Math.floor(r.y1 / CELL); y++) ks.push(`${x},${y}`);
      return ks;
    };
    const place = (q: Placed) => { placed.push(q); for (const k of cellsOf(q.r)) { const a = grid.get(k); if (a) a.push(q); else grid.set(k, [q]); } };
    const hits = (r: Box) => cellsOf(r).some((k) => grid.get(k)?.some((q) => !q.dead && overlap(r, q.r)));
    // 그려진 핀의 실제 크기는 한 번에 모아 읽는다
    const nodes = new Map<string, HTMLElement>();
    for (const n of el.current?.querySelectorAll<HTMLElement>('[data-pin] .o-pin, [data-pin] .o-pin-s') ?? []) {
      const id = (n.closest('[data-pin]') as HTMLElement | null)?.dataset.pin;
      if (id) nodes.set(id, n);
    }
    const order = [...have.values()].sort((a, b) =>
      Number(b.pin.id === selectedId) - Number(a.pin.id === selectedId) || (b.pin.ym ?? 0) - (a.pin.ym ?? 0) || (b.pin.amount ?? 0) - (a.pin.amount ?? 0));
    const pool: { o: PinObj; x: number; y: number }[] = [];
    for (const o of order) {
      const sel = o.pin.id === selectedId;
      // 지금 그려진 모양은 실제 크기를 재 둔다 (다른 모양으로 바꿨다가 돌아올 때 쓴다)
      if (o.visible && o.pin.amount != null) {   // 실거래 없는 핀은 크기가 정해져 있어 재지 않는다
        const node = nodes.get(String(o.pin.id));
        if (node && node.offsetWidth) o.box[node.classList.contains('o-pin-s') ? 'small' : 'full'] = { w: node.offsetWidth, h: node.offsetHeight };
      }
      const pt = proj.fromCoordToOffset(o.marker.getPosition());
      const rect = (mode: 'full' | 'small'): Box => {
        const est = estimateBox(o.pin, unit, mode, sel);
        const got = !sel ? o.box[mode] : null;
        const b = got ? { w: Math.max(got.w, est.w * 0.85), h: got.h } : est;
        const tail = mode === 'full' ? 8 : 6;
        return { x0: pt.x - b.w / 2 - 4, x1: pt.x + b.w / 2 + 4, y0: pt.y - b.h - tail - 3, y1: pt.y + 2 };
      };
      const rf = rect('full');
      if (sel || !hits(rf)) { place({ r: rf, o }); o.mode = 'full'; draw(o, sel); continue; }
      const rs = rect('small');
      if (!hits(rs)) { place({ r: rs, o }); o.mode = 'small'; draw(o, sel); continue; }
      pool.push({ o, x: pt.x, y: pt.y });
    }
    // 작은 핀도 겹치면 가까운 것끼리 묶는다. 300개 넘게 겹치면 더 크게 묶는다
    const R = pool.length > 300 ? 90 : 48;
    const groups: { x: number; y: number; items: typeof pool }[] = [];
    for (const p of pool) {
      const g = groups.find((q) => Math.hypot(q.x - p.x, q.y - p.y) < R);
      if (g) { g.items.push(p); g.x += (p.x - g.x) / g.items.length; g.y += (p.y - g.y) / g.items.length; }
      else groups.push({ x: p.x, y: p.y, items: [p] });
    }
    // 혼자 남은 핀은 두 배 거리 안의 묶음에 넣는다
    for (const g of groups.filter((q) => q.items.length === 1)) {
      const near = groups.filter((q) => q !== g && q.items.length > 1)
        .map((q) => ({ q, d: Math.hypot(q.x - g.x, q.y - g.y) })).filter((x) => x.d < R * 2).sort((a, b) => a.d - b.d)[0];
      if (near) { near.q.items.push(g.items[0]); g.items = []; }
    }
    const DIRS = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
    const made: { r: Box; n: number; marker: any; key: string; top: Pin }[] = [];
    // 묶음에 적는 "최고" 금액: 지금 보는 단위(총액·단가) 기준
    const val = (p: Pin) => (unit === 'ppy' ? p.ppy ?? 0 : p.amount ?? 0);
    const topText = (p: Pin) => (unit === 'ppy' ? (ppy(p.ppy) ?? won(p.amount)) : won(p.amount)) ?? '';
    groups.sort((a, b) => Number(a.items.length === 1) - Number(b.items.length === 1));   // 혼자 남은 핀은 맨 뒤
    for (const g of groups) {
      if (!g.items.length) continue;
      // 그래도 혼자면 "1건"이 되지 않게, 그 핀이 부딪친 핀(선택한 핀 제외)을 같이 묶는다
      if (g.items.length === 1) {
        const me = g.items[0];
        const mine = { x0: me.x - 30, x1: me.x + 30, y0: me.y - 30, y1: me.y };
        const i = placed.findIndex((q) => q.o && q.o.pin.id !== selectedId && overlap(mine, q.r));
        if (i >= 0) {
          const q = placed.splice(i, 1)[0];
          q.dead = true;
          const pt = proj.fromCoordToOffset(q.o!.marker.getPosition());
          g.items.push({ o: q.o!, x: pt.x, y: pt.y });
          g.x = (me.x + pt.x) / 2; g.y = (me.y + pt.y) / 2;
        } else {
          // 묶음 핀하고만 부딪쳤으면 그 묶음에 넣는다
          const c = made.find((q) => overlap(mine, q.r)) ?? made.sort((a, b) => Math.hypot((a.r.x0 + a.r.x1) / 2 - me.x, a.r.y1 - me.y) - Math.hypot((b.r.x0 + b.r.x1) / 2 - me.x, b.r.y1 - me.y))[0];
          if (c) {
            c.n += 1; me.o.mode = 'hidden'; draw(me.o, false);
            if (val(me.o.pin) > val(c.top)) c.top = me.o.pin;
            c.marker.setIcon({ content: clusterHtml(c.n, c.key, topText(c.top)), anchor: new nm.Point(0, 0) });
          } else { me.o.mode = 'small'; draw(me.o, false); }
          continue;
        }
      }
      const topOf = () => g.items.reduce((a, it) => (val(it.o.pin) > val(a) ? it.o.pin : a), g.items[0].o.pin);
      const half = clusterHalf(g.items.length, topText(topOf()));
      const box = (x: number, y: number): Box => ({ x0: x - half.w - 2, x1: x + half.w + 2, y0: y - half.h - 2, y1: y + half.h + 2 });
      // 가까운 빈자리(최대 90px)로 옮긴다. 빈자리가 없으면 가리는 핀을 묶음에 넣는다 (겹친 핀 0개)
      let spot: { x: number; y: number } | null = hits(box(g.x, g.y)) ? null : { x: g.x, y: g.y };
      for (const r of [24, 40, 60, 90]) {
        if (spot) break;
        spot = DIRS.map(([dx, dy]) => ({ x: g.x + dx * r, y: g.y + dy * r })).find((q) => !hits(box(q.x, q.y))) ?? null;
      }
      if (!spot) {
        spot = { x: g.x, y: g.y };
        for (let i = placed.length - 1; i >= 0; i--) {
          const q = placed[i];
          if (!q.o || q.o.pin.id === selectedId || !overlap(box(spot.x, spot.y), q.r)) continue;
          g.items.push({ o: q.o, x: 0, y: 0 });
          q.dead = true;
          placed.splice(i, 1);
        }
      }
      for (const it of g.items) { it.o.mode = 'hidden'; draw(it.o, false); }
      place({ r: box(spot.x, spot.y), o: null });
      const c = proj.fromOffsetToCoord(new nm.Point(spot.x, spot.y));
      const key = `${c.lat().toFixed(6)},${c.lng().toFixed(6)}`;
      const marker = new nm.Marker({
        map: m, position: c, clickable: false, zIndex: 2_000_000,   // 묶음 핀은 기본 핀 위 (선택한 핀 아래)
        icon: { content: clusterHtml(g.items.length, key, topText(topOf())), anchor: new nm.Point(0, 0) },
      });
      clusterObjs.current.push(marker);
      made.push({ r: box(spot.x, spot.y), n: g.items.length, marker, key, top: topOf() });
    }

    // ── 실거래 없는 건물의 작은 핀: 금액 핀·묶음이 자리를 잡은 뒤, 빈자리에만 그린다. 겹치면 그리지 않는다 (확대하면 자리가 나서 보인다).
    //    번호 순서로 자리를 잡아, 지도를 끌어도 같은 건물이 남는다. 그리지 않는 건물은 마커도 만들지 않는다 ──
    const nds = ndObjs.current, ndKeep = new Set<number>();
    for (const p of ndPins.current) {
      if (p.id === selectedId) continue;
      const pt = proj.fromCoordToOffset(new nm.LatLng(p.lat, p.lng));
      const w = ndWidth(p);
      const r: Box = { x0: pt.x - w / 2 - 2, x1: pt.x + w / 2 + 2, y0: pt.y - ND_H - ND_TAIL - 2, y1: pt.y + 1 };
      if (hits(r)) continue;
      place({ r, o: null });
      ndKeep.add(p.id);
      if (!nds.has(p.id)) {
        nds.set(p.id, { sig: '', marker: new nm.Marker({ map: m, position: new nm.LatLng(p.lat, p.lng), clickable: false, zIndex: 500_000,
          icon: { content: ndHtml(p), anchor: new nm.Point(0, 0) } }) });
      }
    }
    for (const [id, o] of nds) if (!ndKeep.has(id)) { o.marker.setMap(null); nds.delete(id); }

    // ── 지하철역: 건물 핀과 겹치면 이름을 숨기고 아이콘 원만 ──
    for (const st of stationObjs.current.values()) {
      const pt = proj.fromCoordToOffset(st.marker.getPosition());
      const w = st.s.name.length * 12 + 32;
      const full: Box = { x0: pt.x - w / 2, x1: pt.x + w / 2, y0: pt.y - 13, y1: pt.y + 13 };
      const icon: Box = { x0: pt.x - 10, x1: pt.x + 10, y0: pt.y - 10, y1: pt.y + 10 };
      const mode = !hits(full) ? 'full' : 'icon';
      place({ r: mode === 'full' ? full : icon, o: null });
      const html = stationHtml(st.s, mode === 'icon');
      if (html !== st.sig) { st.marker.setIcon({ content: html, anchor: new nm.Point(0, 0) }); st.sig = html; }
    }

    // ── 금융 지점: 서로 겹치면 "금융 N곳" 묶음 칩, 건물 핀과 겹치면 아이콘 원(지름 20) ──
    const fins = [...finObjs.current.values()].map((f) => ({ f, pt: proj.fromCoordToOffset(f.marker.getPosition()) }));
    const chipBox = (x: number, y: number, label: string): Box => {
      const w = label.length * 12 + 34;
      return { x0: x - w / 2, x1: x + w / 2, y0: y - 32, y1: y };
    };
    const fgroups: { x: number; y: number; items: typeof fins }[] = [];
    for (const it of fins.sort((a, b) => Number(b.f.b.id === highlightBranch) - Number(a.f.b.id === highlightBranch))) {
      const hl = it.f.b.id === highlightBranch;
      const g = hl ? null : fgroups.find((q) => !q.items.some((x) => x.f.b.id === highlightBranch)
        && overlap(chipBox(q.x, q.y, '금융 00곳'), chipBox(it.pt.x, it.pt.y, it.f.b.brand)));
      if (g) { g.items.push(it); g.x += (it.pt.x - g.x) / g.items.length; g.y += (it.pt.y - g.y) / g.items.length; }
      else fgroups.push({ x: it.pt.x, y: it.pt.y, items: [it] });
    }
    for (const g of fgroups) {
      const lead = g.items[0].f;
      const hl = lead.b.id === highlightBranch;
      const many = g.items.length > 1;
      const label = many ? UI.area.finance.groupChip(g.items.length) : lead.b.brand;
      const small = !hl && hits(chipBox(g.x, g.y, label));
      place({ r: small ? { x0: g.x - 10, x1: g.x + 10, y0: g.y - 26, y1: g.y - 6 } : chipBox(g.x, g.y, label), o: null });
      g.items.forEach((it, i) => {
        const f = it.f;
        // 묶음은 첫 지점 마커 하나에 그리고 나머지는 숨긴다
        const html = i > 0 ? '' : finHtml(f.b, { hl, small, group: many ? g.items.length : 0, at: many ? proj.fromOffsetToCoord(new nm.Point(g.x, g.y)) : null });
        if (i > 0) { if (f.visible) { f.marker.setVisible(false); f.visible = false; } return; }
        if (!f.visible) { f.marker.setVisible(true); f.visible = true; }
        if (many) f.marker.setPosition(proj.fromOffsetToCoord(new nm.Point(g.x, g.y)));
        else f.marker.setPosition(new nm.LatLng(f.b.lat, f.b.lng));
        if (html !== f.sig) { f.marker.setIcon({ content: html, anchor: new nm.Point(0, 0) }); f.marker.setZIndex(hl ? 150 : 100); f.sig = html; }
      });
    }
  };
  layoutRef.current = layout;

  useEffect(() => {
    if (!ready) return;
    const nm = window.naver.maps, have = pinObjs.current;
    const css = getComputedStyle(el.current!);
    const token = (name: string) => css.getPropertyValue(name).trim();
    // 실거래 없는 건물(선택한 것 제외)은 작은 핀으로 따로 그린다 (layout). 유동인구를 켜면 그리지 않는다
    ndPins.current = level === 'parcel' && !popOn ? pins.filter((p) => p.amount == null && p.id !== selectedId).sort((a, b) => a.id - b.id) : [];
    const list = level === 'parcel' ? pins.filter((p) => p.amount != null || p.id === selectedId) : [];
    if (selectedPin && !list.some((p) => p.id === selectedPin.id)) list.push(selectedPin);
    const keep = new Set(list.map((p) => p.id));
    for (const [id, o] of have) if (!keep.has(id)) { o.marker.setMap(null); o.polygon?.setMap(null); have.delete(id); }
    for (const p of list) {
      const sel = p.id === selectedId;
      const tok = POLYGON_TOKENS(p.kind as Kind);
      // 유동인구를 켜면 건물 영역의 종류 색 채움은 끈다 (선택한 건물 테두리는 남긴다)
      const style = { fillColor: token(tok.fill), fillOpacity: popOn ? 0 : 0.75, strokeColor: token(tok.selectedStroke), strokeWeight: sel ? 2 : 0, strokeOpacity: 1 };
      const cur = have.get(p.id);
      // 실거래가 없는 건물은 핀 목록에 도형이 없다. 선택했을 때만 상세 응답의 도형을 그리고, 선택을 풀면 지운다
      const ring = p.polygon ?? (sel && selectedPin?.id === p.id ? selectedPin.polygon : null);
      const mk = () => (ring && ring.length > 3
        ? new nm.Polygon({ map: map.current, paths: [ring.map(([lng, lat]) => new nm.LatLng(lat, lng))], clickable: false, zIndex: 2, ...style })
        : null);
      if (cur) {
        cur.pin = p;
        if (cur.polygon && !ring) { cur.polygon.setMap(null); cur.polygon = null; }
        else if (!cur.polygon && ring) cur.polygon = mk();
        else cur.polygon?.setOptions(style);
        cur.sig = ''; draw(cur, sel); continue;
      }
      const polygon = mk();
      const marker = new nm.Marker({ map: map.current, position: new nm.LatLng(p.lat, p.lng), clickable: false, zIndex: zOf(p, 'full', sel) });
      const o: PinObj = { marker, polygon, sig: '', pin: p, mode: 'full', visible: true, box: { full: null, small: null } };
      draw(o, sel);
      have.set(p.id, o);
    }
    // 새로 그린 핀의 실제 크기를 잰 뒤 겹침을 본다
    const raf = requestAnimationFrame(() => layout());
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pins, level, unit, showRent, selectedId, selectedPin, favs, popOn]);

  // ── 유동인구 (캔버스 C-21) ──
  // 동 단계: 상권 영역을 5단계 색(투명도 0.6, 테두리 orange-600 1.5px)으로 칠하고 가운데에 이름과 배수 라벨
  // 필지 단계: 상권 영역은 옅게, 상권 안쪽 250m 격자만 같은 5단계 색. 상권 밖, 자료 없는 곳은 칠하지 않는다
  const pop = props.pop;
  useEffect(() => {
    if (!ready) return;
    const nm = window.naver.maps, m = map.current;
    const css = getComputedStyle(el.current!);
    const token = (name: string) => css.getPropertyValue(name).trim();
    const hour = pop?.hour ?? 0;
    const parcel = level === 'parcel';
    // 상권 영역
    const trades = pop?.trades && level !== 'gu' ? pop.trades.trades.filter((t) => t.mult[hour] != null) : [];
    const have = tradeObjs.current;
    const keep = new Set(trades.map((t) => t.code));
    for (const [id, o] of have) if (!keep.has(id)) { o.polygon.setMap(null); have.delete(id); }
    for (const t of trades) {
      const lv = popLevel(t.mult[hour]!);
      const sel = pop?.sel?.kind === 'trade' && pop.sel.code === t.code;
      const sig = `${lv}|${sel}|${parcel}`;
      const style = {
        fillColor: token(POP_TOKENS[lv]), fillOpacity: parcel ? 0.15 : 0.6,
        strokeColor: token(sel ? '--foreground' : '--orange-600'), strokeWeight: sel ? 3 : parcel ? 1 : 1.5, strokeOpacity: parcel && !sel ? 0.6 : 1,
        zIndex: sel ? 5 : 3,
      };
      const cur = have.get(t.code);
      if (cur) { if (cur.sig !== sig) { cur.polygon.setOptions(style); cur.sig = sig; } continue; }
      have.set(t.code, { sig, polygon: new nm.Polygon({ map: m, paths: t.poly.map((ring) => ring.map(([lng, lat]) => new nm.LatLng(lat, lng))), clickable: false, ...style }) });
    }
    // 상권 안 격자 (필지 단계)
    const grid = pop?.grid ?? null;
    const cells = grid && parcel ? grid.cells : [];
    const haveC = cellObjs.current;
    const keepC = new Set(cells.map((c) => c.id));
    for (const [id, o] of haveC) if (!keepC.has(id)) { o.polygon.setMap(null); haveC.delete(id); }
    const ref = grid?.seoul[hour] ?? 0;
    for (const c of cells) {
      const x = multipleOf(c.pop[hour], ref);
      const sel = pop?.sel?.kind === 'cell' && pop.sel.id === c.id;
      const lv = x == null ? -1 : popLevel(x);
      const sig = `${lv}|${sel}`;
      const style = lv < 0
        ? { fillOpacity: 0, strokeOpacity: sel ? 1 : 0, strokeColor: token('--foreground'), strokeWeight: sel ? 3 : 0 }
        : { fillColor: token(POP_TOKENS[lv]), fillOpacity: 0.6, strokeColor: token(sel ? '--foreground' : '--background'), strokeWeight: sel ? 3 : 1, strokeOpacity: 1 };
      const cur = haveC.get(c.id);
      if (cur) { if (cur.sig !== sig) { cur.polygon.setOptions({ ...style, zIndex: sel ? 7 : 6 }); cur.sig = sig; } continue; }
      haveC.set(c.id, {
        sig, poly: c.poly,
        polygon: new nm.Polygon({ map: m, paths: [c.poly.map(([lng, lat]) => new nm.LatLng(lat, lng))], clickable: false, zIndex: sel ? 7 : 6, ...style }),
      });
    }
    // 라벨 (동 단계): 흰 배경, 위 줄 상권 이름, 아래 줄 배수. 선택한 상권은 검정 배경. 겹치면 큰 배수부터 남긴다
    for (const l of tradeLabels.current) l.setMap(null);
    tradeLabels.current = [];
    if (!parcel && m && trades.length) {
      const proj = m.getProjection();
      const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
      // 지하철역 마커 자리. 상권 라벨이 역 이름을 덮지 않게 위나 아래로 비켜 놓는다
      const stRects = (props.stations ?? []).map((s) => {
        const o = proj.fromCoordToOffset(new nm.LatLng(s.lat, s.lng)), sw = s.name.length * 12 + 30;
        return { x0: o.x - sw / 2, x1: o.x + sw / 2, y0: o.y - 14, y1: o.y + 14 };
      });
      const hit = (r: { x0: number; x1: number; y0: number; y1: number }, list: typeof placed) => list.some((q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0);
      const order = [...trades].sort((a, b) =>
        Number(pop?.sel?.kind === 'trade' && pop.sel.code === b.code) - Number(pop?.sel?.kind === 'trade' && pop.sel.code === a.code) || b.mult[hour]! - a.mult[hour]!);
      for (const t of order) {
        const sel = pop?.sel?.kind === 'trade' && pop.sel.code === t.code;
        const pt = proj.fromCoordToOffset(new nm.LatLng(t.label[0], t.label[1]));
        const w = Math.max(t.name.length * 12, 40) + 18, hgt = 38;
        const at = (dy: number) => ({ x0: pt.x - w / 2, x1: pt.x + w / 2, y0: pt.y + dy - hgt / 2, y1: pt.y + dy + hgt / 2 });
        const dy = [0, -36, 36].find((d) => !hit(at(d), stRects) && !hit(at(d), placed)) ?? (hit(at(0), placed) ? null : 0);
        if (dy == null && !sel) continue;
        const off = dy ?? 0, r = at(off);
        placed.push(r);
        const mult = t.mult[hour]!;
        const html = `<button type="button" class="o-trade-label${sel ? ' sel' : ''}" data-trade="${esc(t.code)}" aria-label="${esc(UI.area.pop.tradeAria(t.name, mult >= 10 ? mult.toFixed(0) : mult.toFixed(1)))}" aria-pressed="${sel}">
          <span class="n">${esc(t.name)}</span><span class="v">${mult >= 10 ? mult.toFixed(0) : mult.toFixed(1)}배</span></button>`;
        tradeLabels.current.push(new nm.Marker({ map: m, position: new nm.LatLng(t.label[0], t.label[1]), clickable: false, zIndex: sel ? 900 : 300, icon: { content: html, anchor: new nm.Point(0, -off) } }));
      }
    }
  }, [ready, pop, level, props.stations]);

  // ── 지하철역 마커 (금융 지점 레이어, 유동인구 레이어). 건물 핀보다 아래에 그린다 ──
  const { stations } = props;
  useEffect(() => {
    if (!ready) return;
    const nm = window.naver.maps, have = stationObjs.current;
    const list = level !== 'gu' ? stations : [];
    const keep = new Set(list.map((s) => s.name));
    for (const [k, o] of have) if (!keep.has(k)) { o.marker.setMap(null); have.delete(k); }
    for (const s of list) {
      if (have.has(s.name)) continue;
      const html = stationHtml(s, false);
      have.set(s.name, {
        s, sig: html,
        marker: new nm.Marker({ map: map.current, position: new nm.LatLng(s.lat, s.lng), clickable: false, zIndex: 120, icon: { content: html, anchor: new nm.Point(0, 0) } }),
      });
    }
    const raf = requestAnimationFrame(() => layoutRef.current());
    return () => cancelAnimationFrame(raf);
  }, [ready, stations, level]);

  // ── 금융 지점 마커: 금액 없이 아이콘과 이름만 (건물 핀과 헷갈리지 않게). 모양은 겹침 판정(layout)이 정한다 ──
  const { branches, radiusAt, highlightBranch } = props;
  useEffect(() => {
    if (!ready) return;
    const nm = window.naver.maps, have = finObjs.current;
    const list = level === 'parcel' ? branches : [];
    const keep = new Set(list.map((b) => b.id));
    for (const [id, o] of have) if (!keep.has(id)) { o.marker.setMap(null); have.delete(id); }
    for (const b of list) {
      const cur = have.get(b.id);
      if (cur) { cur.b = b; continue; }
      have.set(b.id, {
        b, sig: '', visible: true,
        marker: new nm.Marker({ map: map.current, position: new nm.LatLng(b.lat, b.lng), zIndex: 100, clickable: false }),
      });
    }
    const raf = requestAnimationFrame(() => layoutRef.current());
    return () => cancelAnimationFrame(raf);
  }, [ready, branches, level, highlightBranch]);

  // ── 선택한 건물의 반경 500m ──
  useEffect(() => {
    if (!ready) return;
    radiusObj.current?.circle.setMap(null);
    radiusObj.current?.label.setMap(null);
    radiusObj.current = null;
    if (!radiusAt || level !== 'parcel') return;
    const nm = window.naver.maps;
    const css = getComputedStyle(el.current!);
    const center = new nm.LatLng(radiusAt.lat, radiusAt.lng);
    const circle = new nm.Circle({
      map: map.current, center, radius: radiusAt.meters, clickable: false,
      strokeColor: css.getPropertyValue('--emerald-600').trim(), strokeWeight: 1.5, strokeStyle: 'shortdash',
      fillColor: css.getPropertyValue('--emerald-100').trim(), fillOpacity: 0.3,
    });
    const top = radiusAt.lat + radiusAt.meters / 111_000;
    const label = new nm.Marker({
      map: map.current, position: new nm.LatLng(top, radiusAt.lng), clickable: false, zIndex: 50,
      icon: { content: `<span class="o-radius-label">${UI.area.finance.radius}</span>`, anchor: new nm.Point(0, 0) },
    });
    radiusObj.current = { circle, label };
  }, [ready, radiusAt, level]);

  return (
    <>
      <div ref={el} className="o-map-canvas" />
      {failed && <div className="o-map-msg"><p className="o-sm o-mf">{UI.map.keyMissing}</p></div>}
    </>
  );
});

export default OfficeMap;
