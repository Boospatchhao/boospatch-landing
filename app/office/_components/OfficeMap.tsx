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
import type { AreaItem, Pin } from '../_lib/types';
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
    dot: 다른 핀과 겹쳐 진 핀은 종류 색 12px 점으로 줄인다 (눌러도 선택된다) */
function pinHtml(p: Pin, o: { unit: 'total' | 'ppy'; sel: boolean; fav: boolean; rent: boolean; dot: boolean }): string {
  const amount = o.unit === 'ppy' ? (ppy(p.ppy) ?? won(p.amount)) : won(p.amount);
  const label = UI.area.finance.pinLabel(p.jibun, KIND_LABEL[p.kind], ymText(p.ym) ?? '', amount ?? '');
  if (o.dot) {
    return `<button type="button" class="o-pin-btn dot" data-pin="${p.id}" aria-label="${esc(label)}" aria-pressed="false"><span class="o-pin-dot ${p.kind}"></span></button>`;
  }
  return `<button type="button" class="o-pin-btn" data-pin="${p.id}" aria-label="${esc(label)}" aria-pressed="${o.sel}">
    <span class="o-pin ${p.kind}${o.sel ? ' sel' : ''}"><span class="band">${KIND_SHORT[p.kind]} · ${ymPin(p.ym) ?? ''}</span><span class="amt">${amount}</span><span class="tail" aria-hidden="true"></span>${
      o.rent ? '<span class="rent"></span>' : ''}${o.fav ? `<span class="fav">${HEART_SVG}</span>` : ''}</span></button>`;
}

/** 핀 상자 크기 추정 (아직 그려 본 적 없는 핀). 위 띠와 아래 칸 중 넓은 쪽 */
function estimateBox(p: Pin, unit: 'total' | 'ppy', sel: boolean): { w: number; h: number } {
  const amount = (unit === 'ppy' ? (ppy(p.ppy) ?? won(p.amount)) : won(p.amount)) ?? '';
  const band = `${KIND_SHORT[p.kind]} · ${ymPin(p.ym) ?? ''}`;
  return { w: Math.max(band.length * 7 + 14, amount.length * (sel ? 10 : 9) + 18), h: (sel ? 26 : 22) + 16 + 2 };
}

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
  const pinObjs = useRef(new Map<number, { marker: any; polygon: any | null; sig: string; pin: Pin; dot: boolean; box: { w: number; h: number } | null }>());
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
    const onClick = (e: MouseEvent) => {
      const t = (e.target as HTMLElement).closest?.('[data-pin],[data-area],[data-branch]') as HTMLElement | null;
      if (!t) return;
      if (t.dataset.branch) cb.current.onPickBranch(t.dataset.branch);
      else if (t.dataset.pin) cb.current.onPickPin(Number(t.dataset.pin));
      else {
        const a = cb.current.areas.find((x) => x.code === t.dataset.area);
        if (a) cb.current.onPickArea(a);
      }
    };
    node?.addEventListener('click', onClick);
    return () => {
      dead = true;
      if (timer) clearTimeout(timer);
      node?.removeEventListener('click', onClick);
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

  // ── 구·동 말풍선 ──
  useEffect(() => {
    if (!ready) return;
    const nm = window.naver.maps, have = areaMarkers.current;
    const want = level === 'parcel' ? [] : areas.filter((a) => a.level === level);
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
  }, [ready, areas, level, showRent]);

  // ── 건물 핀과 건물 영역 ──
  // 그리는 순서: 건물 영역 < 금융 지점·지하철역 < 건물 핀(최근 거래가 위) < 선택한 핀
  const pinZ = (p: Pin, sel: boolean) => (sel ? 3_000_000 : 1_000_000 + p.ym);
  const draw = (o: { marker: any; pin: Pin; dot: boolean; sig: string }, sel: boolean) => {
    const html = pinHtml(o.pin, { unit, sel, fav: favs.has(o.pin.id), rent: showRent && o.pin.hasRent, dot: o.dot && !sel });
    if (html === o.sig) return;
    o.marker.setIcon({ content: html, anchor: new window.naver.maps.Point(0, 0) });
    o.marker.setZIndex(o.dot && !sel ? 500_000 + o.pin.ym : pinZ(o.pin, sel));
    o.sig = html;
  };
  /** 핀끼리 겹치면 최근 거래가 이긴다. 진 핀은 점으로 줄이고, 확대해서 자리가 생기면 다시 핀으로 (기획서 8-4) */
  const layout = () => {
    const m = map.current, have = pinObjs.current;
    if (!m || !have.size) return;
    const proj = m.getProjection();
    const order = [...have.values()].sort((a, b) =>
      Number(b.pin.id === selectedId) - Number(a.pin.id === selectedId) || b.pin.ym - a.pin.ym || b.pin.amount - a.pin.amount);
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    for (const o of order) {
      const sel = o.pin.id === selectedId;
      if (!o.dot) {
        // 지금 그려진 핀은 실제 크기를 재 둔다 (줄였다가 다시 펼칠 때 쓴다)
        const node = el.current?.querySelector(`[data-pin="${o.pin.id}"] .o-pin`) as HTMLElement | null;
        if (node && node.offsetWidth) o.box = { w: node.offsetWidth, h: node.offsetHeight };
      }
      const box = o.box ?? estimateBox(o.pin, unit, sel);
      const pt = proj.fromCoordToOffset(o.marker.getPosition());
      const r = { x0: pt.x - box.w / 2 - 2, x1: pt.x + box.w / 2 + 2, y0: pt.y - box.h - 8, y1: pt.y };
      const hit = !sel && placed.some((q) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0);
      o.dot = hit;
      if (!hit) placed.push(r);
      draw(o, sel);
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
      const style = { fillColor: token(tok.fill), fillOpacity: 0.75, strokeColor: token(tok.selectedStroke), strokeWeight: sel ? 2 : 0, strokeOpacity: 1 };
      const cur = have.get(p.id);
      if (cur) { cur.pin = p; cur.polygon?.setOptions(style); draw(cur, sel); continue; }
      const polygon = p.polygon && p.polygon.length > 3
        ? new nm.Polygon({ map: map.current, paths: [p.polygon.map(([lng, lat]) => new nm.LatLng(lat, lng))], clickable: false, zIndex: 1, ...style })
        : null;
      const marker = new nm.Marker({ map: map.current, position: new nm.LatLng(p.lat, p.lng), clickable: false, zIndex: pinZ(p, sel) });
      const o = { marker, polygon, sig: '', pin: p, dot: false, box: null };
      draw(o, sel);
      have.set(p.id, o);
    }
    // 새로 그린 핀의 실제 크기를 잰 뒤 겹침을 본다
    const raf = requestAnimationFrame(() => layout());
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pins, level, unit, showRent, selectedId, selectedPin, favs]);

  // ── 지하철역 마커 (금융 지점 레이어) ──
  const { stations } = props;
  useEffect(() => {
    if (!ready) return;
    const nm = window.naver.maps, have = stationObjs.current;
    const list = level === 'parcel' ? stations : [];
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
