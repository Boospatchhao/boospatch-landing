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
import { ppy, rentPpy, won, ymPin } from '../_lib/format';
import { KIND_LABEL, UI } from '../_lib/labels.ui';
import type { AreaItem, Pin } from '../_lib/types';
import type { Bbox } from '../_lib/api';
import { HEART_SVG } from './icons';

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
  compact: boolean;              // 모바일: 핀에 금액만
  onState: (s: MapState) => void;
  onPickArea: (a: AreaItem) => void;
  onPickPin: (id: number) => void;
  onUserMove: () => void;        // 사용자가 지도를 움직이기 시작함 (모바일 시트 접기)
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

function pinHtml(p: Pin, o: { unit: 'total' | 'ppy'; sel: boolean; fav: boolean; rent: boolean; compact: boolean }): string {
  const text = o.unit === 'ppy' ? (ppy(p.ppy) ?? won(p.amount)) : won(p.amount);
  const label = `${KIND_LABEL[p.kind]} ${text} ${ymPin(p.ym) ?? ''}`;
  return `<button type="button" class="o-pin-btn" data-pin="${p.id}" aria-label="${esc(label)}" aria-pressed="${o.sel}">
    <span class="o-pin ${p.kind}${o.sel ? ' sel' : ''}"><span>${text}</span>${o.compact ? '' : `<span class="ym">${ymPin(p.ym) ?? ''}</span>`}${
      o.rent ? '<span class="rent"></span>' : ''}${o.fav ? `<span class="fav">${HEART_SVG}</span>` : ''}</span></button>`;
}

const OfficeMap = forwardRef<MapHandle, Props>(function OfficeMap(props, ref) {
  const { initial, areas, pins, level, unit, showRent, selectedId, selectedPin, favs, compact } = props;
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const cad = useRef<any>(null);
  const cb = useRef(props);
  cb.current = props;
  const areaMarkers = useRef(new Map<string, { marker: any; sig: string }>());
  const pinObjs = useRef(new Map<number, { marker: any; polygon: any | null; sig: string }>());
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
      }));
      listeners.push(nm.Event.addListener(m, 'dragstart', () => cb.current.onUserMove()));
      listeners.push(nm.Event.addListener(m, 'pinch', () => cb.current.onUserMove()));
      timer = setTimeout(emit, MAP.idleDebounceMs);   // 화면이 다 붙은 뒤에 첫 범위를 알린다
      setReady(true);
    }).catch(() => { if (!dead) setFailed(true); });

    const node = el.current;
    const onClick = (e: MouseEvent) => {
      const t = (e.target as HTMLElement).closest?.('[data-pin],[data-area]') as HTMLElement | null;
      if (!t) return;
      if (t.dataset.pin) cb.current.onPickPin(Number(t.dataset.pin));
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
      const html = pinHtml(p, { unit, sel, fav: favs.has(p.id), rent: showRent && p.hasRent, compact });
      const sig = `${html}|${sel}`;
      const cur = have.get(p.id);
      const tok = POLYGON_TOKENS(p.kind as Kind);
      const style = { fillColor: token(tok.fill), fillOpacity: 0.75, strokeColor: token(tok.selectedStroke), strokeWeight: sel ? 2 : 0, strokeOpacity: 1 };
      // 겹치면 최근 거래가 위로, 선택한 건물이 맨 위로
      const z = sel ? 999_999 : p.ym;
      if (cur) {
        if (cur.sig !== sig) {
          cur.marker.setIcon({ content: html, anchor: new nm.Point(0, 0) });
          cur.marker.setZIndex(z);
          cur.polygon?.setOptions(style);
          cur.sig = sig;
        }
        continue;
      }
      const polygon = p.polygon && p.polygon.length > 3
        ? new nm.Polygon({ map: map.current, paths: [p.polygon.map(([lng, lat]) => new nm.LatLng(lat, lng))], clickable: false, ...style })
        : null;
      const marker = new nm.Marker({
        map: map.current, position: new nm.LatLng(p.lat, p.lng), icon: { content: html, anchor: new nm.Point(0, 0) }, zIndex: z, clickable: false,
      });
      have.set(p.id, { marker, polygon, sig });
    }
  }, [ready, pins, level, unit, showRent, selectedId, selectedPin, favs, compact]);

  return (
    <>
      <div ref={el} className="o-map-canvas" />
      {failed && <div className="o-map-msg"><p className="o-sm o-mf">{UI.map.keyMissing}</p></div>}
    </>
  );
});

export default OfficeMap;
