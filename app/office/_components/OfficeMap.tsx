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
import type { AreaItem, Pin, PopulationGrid } from '../_lib/types';
import { multipleOf, popLevel, timesText, topPctOf } from '../_lib/population';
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
  /** 유동인구 레이어 (기획서 12-13). 켜면 건물 영역 채움과 동 말풍선을 숨긴다 */
  pop: { grid: PopulationGrid | null; hour: number; cell: string | null; card: boolean } | null;
  onPickCell: (id: string | null) => void;
}
type Mode = 'full' | 'small' | 'hidden';
const POP_OPACITY = [0.4, 0.5, 0.6, 0.7, 0.8];
const POP_TOKENS = ['--orange-100', '--orange-200', '--orange-300', '--orange-400', '--orange-600'];

interface PinObj {
  marker: any; polygon: any | null; sig: string; pin: Pin; mode: Mode; visible: boolean;
  box: { full: { w: number; h: number } | null; small: { w: number; h: number } | null };
}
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

/** 핀 상자 크기 추정 (아직 그려 본 적 없는 핀). 위 띠와 아래 칸 중 넓은 쪽 */
function estimateBox(p: Pin, unit: 'total' | 'ppy', mode: 'full' | 'small', sel: boolean): { w: number; h: number } {
  const amount = (unit === 'ppy' ? (ppy(p.ppy) ?? won(p.amount)) : won(p.amount)) ?? '';
  if (mode === 'small') return { w: 34 + amount.length * 8, h: 22 };
  const band = `${KIND_SHORT[p.kind]} · ${ymPin(p.ym) ?? ''}`;
  return { w: Math.max(band.length * 7 + 14, amount.length * (sel ? 10 : 9) + 18), h: (sel ? 26 : 22) + 16 + 2 };
}
function clusterHtml(n: number, key: string, big: boolean): string {
  return `<button type="button" class="o-cluster-btn" data-cluster="${key}" aria-label="${esc(UI.quick.cluster(n))}"><span class="o-cluster${big ? ' big' : ''}"><span class="n">${n}</span><span class="u">${UI.quick.clusterUnit}</span></span></button>`;
}
const fmtPeople = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}명`;

function stationHtml(s: StationMarker): string {
  const t = lineToken(s.lines);
  return `<span class="o-station" role="img" aria-label="${esc(s.name)}"><span class="ring" style="background:var(${t});color:var(${lineIconOnLight(t) ? '--foreground' : '--background'})">${TRAIN_SVG}</span>${esc(s.name)}</span>`;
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
  const cellObjs = useRef(new Map<string, { polygon: any; sig: string; poly: [number, number][] }>());
  const cellCard = useRef<any>(null);
  const stationObjs = useRef(new Map<string, { marker: any }>());
  const layoutRef = useRef<() => void>(() => {});
  const finObjs = useRef(new Map<string, { marker: any; sig: string }>());
  const radiusObj = useRef<{ circle: any; label: any } | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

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
      const t = (e.target as HTMLElement).closest?.('[data-pin],[data-area],[data-branch],[data-cluster]') as HTMLElement | null;
      if (!t) {
        // 유동인구 격자: 지도를 끌지 않고 누른 곳의 격자를 고른다
        const pop = cb.current.pop, m = map.current;
        if (!pop?.grid || !m || !node || (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6)) return;
        const r = node.getBoundingClientRect();
        const c = m.getProjection().fromOffsetToCoord(new window.naver.maps.Point(e.clientX - r.left, e.clientY - r.top));
        const hit = pop.grid.cells.find((g) => inPoly(c.lng(), c.lat(), g.poly));
        cb.current.onPickCell(hit && hit.id !== pop.cell ? hit.id : null);
        return;
      }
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
    for (const a of want) {
      const html = areaHtml(a, showRent);
      const cur = have.get(a.code);
      if (cur) { if (cur.sig !== html) { cur.marker.setIcon({ content: html, anchor: new nm.Point(0, 0) }); cur.sig = html; } continue; }
      have.set(a.code, {
        sig: html,
        marker: new nm.Marker({ map: map.current, position: new nm.LatLng(a.lat, a.lng), icon: { content: html, anchor: new nm.Point(0, 0) }, clickable: false }),
      });
    }
  }, [ready, areas, level, showRent, popOn]);

  // ── 건물 핀과 건물 영역 ──
  // 그리는 순서: 유동인구 격자 < 건물 영역 < 금융 지점·지하철역 < 작은 핀 < 기본 핀(최근 거래가 위) < 묶음 핀 < 선택한 핀
  const zOf = (p: Pin, mode: Mode, sel: boolean) => (sel ? 3_000_000 : mode === 'small' ? 600_000 + p.ym : 1_000_000 + p.ym);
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
  /** 겹칠 때 3단계 (기획서 8-4): 최근 거래부터 자리를 잡는다. 기본 핀 → 작은 핀 → 묶음 핀. 점으로 줄이지 않는다 */
  const layout = () => {
    const m = map.current, have = pinObjs.current;
    for (const c of clusterObjs.current) c.setMap(null);
    clusterObjs.current = [];
    if (!m || !have.size) return;
    const proj = m.getProjection();
    const order = [...have.values()].sort((a, b) =>
      Number(b.pin.id === selectedId) - Number(a.pin.id === selectedId) || b.pin.ym - a.pin.ym || b.pin.amount - a.pin.amount);
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const hits = (r: { x0: number; x1: number; y0: number; y1: number }) => placed.some((q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0);
    const pool: { o: PinObj; x: number; y: number }[] = [];
    for (const o of order) {
      const sel = o.pin.id === selectedId;
      // 지금 그려진 모양은 실제 크기를 재 둔다 (다른 모양으로 바꿨다가 돌아올 때 쓴다)
      if (o.visible) {
        const node = el.current?.querySelector(`[data-pin="${o.pin.id}"] .o-pin, [data-pin="${o.pin.id}"] .o-pin-s`) as HTMLElement | null;
        if (node && node.offsetWidth) o.box[node.classList.contains('o-pin-s') ? 'small' : 'full'] = { w: node.offsetWidth, h: node.offsetHeight };
      }
      const pt = proj.fromCoordToOffset(o.marker.getPosition());
      const rect = (mode: 'full' | 'small') => {
        const b = (!sel && o.box[mode]) || estimateBox(o.pin, unit, mode, sel);
        const tail = mode === 'full' ? 8 : 6;
        return { x0: pt.x - b.w / 2 - 2, x1: pt.x + b.w / 2 + 2, y0: pt.y - b.h - tail, y1: pt.y };
      };
      const rf = rect('full');
      if (sel || !hits(rf)) { placed.push(rf); o.mode = 'full'; draw(o, sel); continue; }
      const rs = rect('small');
      if (!hits(rs)) { placed.push(rs); o.mode = 'small'; draw(o, sel); continue; }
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
    // 혼자 남은 핀은 두 배 거리 안의 묶음에 넣고, 그래도 혼자면 작은 핀으로 둔다
    for (const g of groups.filter((q) => q.items.length === 1)) {
      const near = groups.filter((q) => q !== g && q.items.length > 1)
        .map((q) => ({ q, d: Math.hypot(q.x - g.x, q.y - g.y) })).filter((x) => x.d < R * 2).sort((a, b) => a.d - b.d)[0];
      if (near) { near.q.items.push(g.items[0]); g.items = []; }
    }
    const nm = window.naver.maps;
    for (const g of groups) {
      if (!g.items.length) continue;
      if (g.items.length === 1) { const o = g.items[0].o; o.mode = 'small'; draw(o, false); continue; }
      for (const it of g.items) { it.o.mode = 'hidden'; draw(it.o, false); }
      // 묶음 핀이 다른 핀의 금액을 가리지 않게, 가까운 빈자리(최대 60px)로 옮긴다
      const half = g.items.length >= 100 ? 22 : 18;
      const box = (x: number, y: number) => ({ x0: x - half, x1: x + half, y0: y - half, y1: y + half });
      let spot = { x: g.x, y: g.y };
      if (hits(box(g.x, g.y))) {
        for (const r of [24, 40, 60]) {
          const free = [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]
            .map(([dx, dy]) => ({ x: g.x + dx * r, y: g.y + dy * r })).find((q) => !hits(box(q.x, q.y)));
          if (free) { spot = free; break; }
        }
      }
      placed.push(box(spot.x, spot.y));
      const c = proj.fromOffsetToCoord(new nm.Point(spot.x, spot.y));
      clusterObjs.current.push(new nm.Marker({
        map: m, position: c, clickable: false, zIndex: 2_000_000,   // 묶음 핀은 기본 핀 위 (선택한 핀 아래)
        icon: { content: clusterHtml(g.items.length, `${c.lat().toFixed(6)},${c.lng().toFixed(6)}`, g.items.length >= 100), anchor: new nm.Point(0, 0) },
      }));
    }
  };
  layoutRef.current = layout;

  useEffect(() => {
    if (!ready) return;
    const nm = window.naver.maps, have = pinObjs.current;
    const css = getComputedStyle(el.current!);
    const token = (name: string) => css.getPropertyValue(name).trim();
    const list = level === 'parcel' ? [...pins] : [];
    if (selectedPin && !list.some((p) => p.id === selectedPin.id)) list.push(selectedPin);
    const keep = new Set(list.map((p) => p.id));
    for (const [id, o] of have) if (!keep.has(id)) { o.marker.setMap(null); o.polygon?.setMap(null); have.delete(id); }
    for (const p of list) {
      const sel = p.id === selectedId;
      const tok = POLYGON_TOKENS(p.kind as Kind);
      // 유동인구를 켜면 건물 영역의 종류 색 채움은 끈다 (선택한 건물 테두리는 남긴다)
      const style = { fillColor: token(tok.fill), fillOpacity: popOn ? 0 : 0.75, strokeColor: token(tok.selectedStroke), strokeWeight: sel ? 2 : 0, strokeOpacity: 1 };
      const cur = have.get(p.id);
      if (cur) { cur.pin = p; cur.polygon?.setOptions(style); cur.sig = ''; draw(cur, sel); continue; }
      const polygon = p.polygon && p.polygon.length > 3
        ? new nm.Polygon({ map: map.current, paths: [p.polygon.map(([lng, lat]) => new nm.LatLng(lat, lng))], clickable: false, zIndex: 2, ...style })
        : null;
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

  // ── 유동인구 격자 (기획서 12-13): 서울 상업지 1칸 평균 대비 5단계 색. 격자 사이 흰 선 1px, 선택한 격자는 2px 테두리 ──
  const pop = props.pop;
  useEffect(() => {
    if (!ready) return;
    const nm = window.naver.maps, have = cellObjs.current;
    const css = getComputedStyle(el.current!);
    const token = (name: string) => css.getPropertyValue(name).trim();
    const grid = pop?.grid ?? null;
    const cells = grid && level !== 'gu' ? grid.cells : [];
    const keep = new Set(cells.map((c) => c.id));
    for (const [id, o] of have) if (!keep.has(id)) { o.polygon.setMap(null); have.delete(id); }
    const ref = grid?.seoul[pop!.hour] ?? 0;
    for (const c of cells) {
      const x = multipleOf(c.pop[pop!.hour], ref);
      const sel = c.id === pop!.cell;
      const lv = x == null ? -1 : popLevel(x);
      const sig = `${lv}|${sel}`;
      const style = lv < 0
        ? { fillOpacity: 0, strokeOpacity: sel ? 1 : 0, strokeColor: token('--foreground'), strokeWeight: sel ? 2 : 0 }
        : { fillColor: token(POP_TOKENS[lv]), fillOpacity: POP_OPACITY[lv], strokeColor: token(sel ? '--foreground' : '--background'), strokeWeight: sel ? 2 : 1, strokeOpacity: 1 };
      const cur = have.get(c.id);
      if (cur) { if (cur.sig !== sig) { cur.polygon.setOptions({ ...style, zIndex: sel ? 1 : 0 }); cur.sig = sig; } continue; }
      have.set(c.id, {
        sig, poly: c.poly,
        polygon: new nm.Polygon({ map: map.current, paths: [c.poly.map(([lng, lat]) => new nm.LatLng(lat, lng))], clickable: false, zIndex: sel ? 1 : 0, ...style }),
      });
    }
    // 데스크톱: 누른 격자 위에 작은 카드 (모바일은 바텀시트 접힘 영역이 대신한다)
    cellCard.current?.setMap(null);
    cellCard.current = null;
    const picked = pop?.card && pop.cell ? cells.find((c) => c.id === pop.cell) : null;
    if (picked && grid) {
      const v = picked.pop[pop!.hour];
      const x = multipleOf(v, ref);
      const top = topPctOf(grid.seoulQ[pop!.hour], v);
      const lat = Math.max(...picked.poly.map((p) => p[1])), lng = picked.poly.reduce((s, p) => s + p[0], 0) / picked.poly.length;
      const basis = UI.area.living.basisAt(grid.daytype, pop!.hour);
      const P = UI.area.pop;
      const html = `<div class="o-cell-card" role="status"><div class="o-xs o-mf">${esc(P.cell(basis))}</div>
        <div class="o-lg o-b7 o-num">${fmtPeople(v)}</div>
        ${x != null ? `<div class="o-sm">${P.times('')[0]}<b class="o-b7">${timesText(x)}배</b></div>` : ''}
        ${top != null ? `<div class="o-xs o-mf">${esc(P.top(UI.area.top(top)))}</div>` : ''}</div>`;
      cellCard.current = new nm.Marker({ map: map.current, position: new nm.LatLng(lat, lng), clickable: false, zIndex: 4_000_000, icon: { content: html, anchor: new nm.Point(0, 0) } });
    }
  }, [ready, pop, level]);

  // ── 지하철역 마커 (금융 지점 레이어) ──
  const { stations } = props;
  useEffect(() => {
    if (!ready) return;
    const nm = window.naver.maps, have = stationObjs.current;
    const list = level !== 'gu' ? stations : [];
    const keep = new Set(list.map((s) => s.name));
    for (const [k, o] of have) if (!keep.has(k)) { o.marker.setMap(null); have.delete(k); }
    for (const s of list) {
      if (have.has(s.name)) continue;
      have.set(s.name, {
        marker: new nm.Marker({ map: map.current, position: new nm.LatLng(s.lat, s.lng), clickable: false, zIndex: 120,
          icon: { content: stationHtml(s), anchor: new nm.Point(0, 0) } }),
      });
    }
  }, [ready, stations, level]);

  // ── 금융 지점 마커: 금액 없이 아이콘과 이름만 (건물 핀과 헷갈리지 않게) ──
  const { branches, radiusAt, highlightBranch } = props;
  useEffect(() => {
    if (!ready) return;
    const nm = window.naver.maps, have = finObjs.current;
    const list = level === 'parcel' ? branches : [];
    const keep = new Set(list.map((b) => b.id));
    for (const [id, o] of have) if (!keep.has(id)) { o.marker.setMap(null); have.delete(id); }
    for (const b of list) {
      const hl = b.id === highlightBranch;
      const html = `<button type="button" class="o-pin-btn o-fin-pin-btn" data-branch="${esc(b.id)}" aria-label="${esc(b.name)}" aria-pressed="${hl}">
        <span class="o-fin-pin ${b.kind}${hl ? ' hl' : ''}">${LANDMARK_SVG}${esc(b.brand)}</span></button>`;
      const cur = have.get(b.id);
      if (cur) {
        if (cur.sig !== html) { cur.marker.setIcon({ content: html, anchor: new nm.Point(0, 0) }); cur.marker.setZIndex(hl ? 150 : 100); cur.sig = html; }
        continue;
      }
      have.set(b.id, {
        sig: html,
        marker: new nm.Marker({ map: map.current, position: new nm.LatLng(b.lat, b.lng), icon: { content: html, anchor: new nm.Point(0, 0) }, zIndex: hl ? 150 : 100, clickable: false }),
      });
    }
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
