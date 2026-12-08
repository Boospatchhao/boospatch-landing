'use client';
/* ==========================================================================
   건물 상세 머리 (16:9) — 직접 찍은 사진 → 네이버 지도 파노라마(로드뷰) → 지도  (2026-12-08 대표 지시)
   · 현장 조사 사진이 있으면 그것을 먼저 보여준다 (지금은 0장, 구조만 있다)
   · 없으면 네이버 지도 JS v3 의 파노라마를 띄운다. 건물 좌표에서 가장 가까운 촬영 지점이 50m 안일 때만,
     그 지점에서 건물 중심을 바라보는 방향으로 연다. 아래 작은 글씨 "네이버 로드뷰 · 촬영 2024년 5월"
   · 50m 안에 없으면 움직이지 않는 작은 지도(건물 영역 채움, 선택 상태 핀) → 지도도 못 불러오면 건물 아이콘 자리
   · 파노라마는 숫자 요약이 그려진 뒤에 불러온다 (afterPaint). 그 전에는 지도가 자리를 채운다
   · 모바일 반 높이 시트(PeekMedia)는 첫 장면만 작게 보여주고 움직이지 않는다. 전체 화면 상세에서는 끌어서 돌려 본다
   · 파노라마·지도 화면을 캡처하거나 저장하는 코드는 없다. 띄우기만 한다. 네이버 로고는 가리지 않는다
   ========================================================================== */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from 'react';
import { loadNaverMaps } from '@/app/redev/_lib/naverMap';
import { KIND_COLOR } from '../_lib/constants';
import { won, ymPin } from '../_lib/format';
import { KIND_SHORT, UI } from '../_lib/labels.ui';
import type { BuildingDetail as Detail } from '../_lib/types';
import { Thumb } from './bits';

const PANO_MAX_M = 50;
const distM = (a: [number, number], b: [number, number]) =>
  Math.hypot((a[0] - b[0]) * 111_000, (a[1] - b[1]) * 111_000 * Math.cos((a[0] * Math.PI) / 180));
/** a 에서 b 를 바라보는 방위각 (북쪽 0°, 시계 방향) */
function bearing(a: [number, number], b: [number, number]): number {
  const r = Math.PI / 180;
  const y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r);
  const x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
/** 파노라마 촬영 시기: getLocation().photodate ('2024-05-17 …' 비슷한 값) → '2024년 5월'. 없거나 못 읽으면 null */
function photoDate(p: any): string | null {
  const v = p?.getLocation?.()?.photodate;
  const m = v ? /(\d{4})\D?(\d{1,2})/.exec(String(v)) : null;
  return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? `${m[1]}년 ${Number(m[2])}월` : null;
}
/** 화면이 한 번 그려진 뒤(숫자 요약이 보인 뒤), 브라우저가 한가할 때 부른다. 돌려주는 함수로 취소한다 */
function afterPaint(cb: () => void): () => void {
  let dead = false;
  const ids: { r?: number; i?: number; t?: ReturnType<typeof setTimeout> } = {};
  ids.r = requestAnimationFrame(() => {
    ids.r = requestAnimationFrame(() => {
      const run = () => { if (!dead) cb(); };
      const ric = (window as any).requestIdleCallback as undefined | ((f: () => void, o: { timeout: number }) => number);
      if (ric) ids.i = ric(run, { timeout: 1500 }); else ids.t = setTimeout(run, 200);
    });
  });
  return () => {
    dead = true;
    if (ids.r != null) cancelAnimationFrame(ids.r);
    if (ids.i != null) (window as any).cancelIdleCallback?.(ids.i);
    if (ids.t != null) clearTimeout(ids.t);
  };
}

type PanoState = { state: string; date: string | null };   // state: wait | ok | far:<m> | error | none
/** 파노라마를 el 안에 띄운다. 가장 가까운 촬영 지점이 50m 안이면 건물 쪽을 바라보게 맞추고 state 가 ok 가 된다 */
function usePano(el: React.RefObject<HTMLDivElement | null>, d: { id: number; lat: number; lng: number }) {
  const [s, setS] = useState<PanoState>({ state: 'wait', date: null });
  const obj = useRef<any>(null);
  useEffect(() => {
    let dead = false;
    const undo: (() => void)[] = [];
    const set = (state: string, date: string | null = null) => { if (!dead) setS({ state, date }); };
    setS({ state: 'wait', date: null });
    const open = () => {
      const nm = window.naver.maps;
      if (dead || !el.current) return;
      const p = new nm.Panorama(el.current, {
        position: new nm.LatLng(d.lat, d.lng), pov: { pan: 0, tilt: 0, fov: 100 },
        logoControl: true, zoomControl: false, aroundControl: false, flightSpot: false,
      });
      obj.current = p;
      undo.push(() => { p?.destroy?.(); obj.current = null; });
      let found = false, status = '';
      const check = () => {
        if (dead || found) return;
        if (status === 'ERROR') { set('error'); return; }   // 파노라마가 없다고 알려 오면 지도로 둔다
        const loc = p.getLocation?.();
        const pos = loc?.coord ?? p.getPosition?.();
        if (!pos || (typeof p.getPanoId === 'function' && !p.getPanoId())) return;
        const at: [number, number] = [pos.lat(), pos.lng()];
        const m = distM(at, [d.lat, d.lng]);
        if (m > PANO_MAX_M) { set(`far:${Math.round(m)}`); return; }
        found = true;
        p.setPov?.({ pan: bearing(at, [d.lat, d.lng]), tilt: 5, fov: 100 });
        set('ok', photoDate(p));
      };
      // 잡혔다는 알림이 빠지는 경우가 있어 조금 뒤에 한 번 더 직접 본다
      nm.Event.addListener(p, 'pano_status', (st: string) => { status = st; check(); });
      nm.Event.addListener(p, 'pano_changed', check);
      const timers = [setTimeout(check, 2000), setTimeout(check, 5000)];
      undo.push(() => timers.forEach(clearTimeout));
    };
    undo.push(afterPaint(() => {
      loadNaverMaps().then(() => {
        // 파노라마 부분 모듈(maps-panorama.js)은 지도 스크립트보다 늦게 올라온다. 올라올 때까지 기다린다 (최대 8초)
        const wait = (left: number) => {
          if (dead) return;
          if (window.naver.maps.Panorama) open();
          else if (left > 0) { const t = setTimeout(() => wait(left - 1), 200); undo.push(() => clearTimeout(t)); }
          else set('none');
        };
        wait(40);
      }).catch(() => set('none'));
    }));
    return () => { dead = true; for (const f of undo) f(); };
    // 건물이 바뀔 때만 다시 만든다 (상세 객체가 새로 와도 같은 건물이면 다시 찾지 않는다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.id]);
  return { ...s, obj };
}

/** 모바일 반 높이 시트의 작은 사진 자리: 사진 → 파노라마 첫 장면(움직이지 않음) → 작은 지도 그림 */
export function PeekMedia({ d }: { d: Detail }) {
  const url = d.photoThumbUrl ?? d.photoUrl ?? null;
  if (url) return <Thumb url={url} size={22} className="s64" />;
  return <PeekPano key={d.id} d={d} />;
}
function PeekPano({ d }: { d: Detail }) {
  const el = useRef<HTMLDivElement>(null);
  const pano = usePano(el, d);
  const ok = pano.state === 'ok';
  return (
    <div className="o-peek-media" data-pano={pano.state} role="img" aria-label={ok ? UI.media.panoCaption : UI.list.mapAlt}>
      <Thumb url={null} size={22} className="s64" map={{ lat: d.lat, lng: d.lng, kind: d.kind }} />
      <div className="o-media-layer" aria-hidden="true" style={{ visibility: ok ? 'visible' : 'hidden', pointerEvents: 'none' }}>
        <div ref={el} style={{ width: '100%', height: '100%' }} />
      </div>
    </div>
  );
}

export function DetailMedia({ d, photoCaption }: { d: Detail; photoCaption: string | null }) {
  if (d.photoUrl) {
    return (
      <>
        <Thumb url={d.photoUrl} size={28} className="wide" caption={UI.list.photoAlt} />
        {photoCaption && <p className="o-xs o-mf" style={{ marginTop: 6 }}>{photoCaption}</p>}
      </>
    );
  }
  return <MapMedia key={d.id} d={d} />;
}

function MapMedia({ d }: { d: Detail }) {
  const M = UI.media;
  const mapEl = useRef<HTMLDivElement>(null);
  const panoEl = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const pano = usePano(panoEl, d);
  const found = pano.state === 'ok';
  const [picked, setPicked] = useState<'map' | 'pano' | null>(null);   // 사용자가 고른 쪽. 고르기 전에는 파노라마가 잡히면 파노라마
  const mode: 'map' | 'pano' = found ? picked ?? 'pano' : 'map';
  // 지도에 가려진 채 만든 파노라마는 보이게 바꿀 때 크기를 다시 알려 줘야 그려진다
  useEffect(() => {
    if (mode !== 'pano' || !pano.obj.current || !panoEl.current) return;
    const nm = window.naver?.maps;
    const el = panoEl.current;
    pano.obj.current.setSize?.(new nm.Size(el.clientWidth, el.clientHeight));
    nm?.Event?.trigger?.(pano.obj.current, 'resize');
  }, [mode, pano.obj]);

  useEffect(() => {
    let dead = false;
    const objs: any[] = [];
    loadNaverMaps().then(() => {
      if (dead || !mapEl.current) return;
      const nm = window.naver.maps;
      const center = new nm.LatLng(d.lat, d.lng);
      const map = new nm.Map(mapEl.current, {
        center, zoom: 18, draggable: false, pinchZoom: false, scrollWheel: false, keyboardShortcuts: false,
        disableDoubleClickZoom: true, disableDoubleTapZoom: true, disableTwoFingerTapZoom: true,
        zoomControl: false, mapDataControl: false, scaleControl: false, mapTypeControl: false, logoControl: true,
      });
      objs.push(map);
      // 모바일 시트가 펼쳐지며 칸 크기가 바뀌면 지도에 새 크기를 알려 타일을 다시 그리게 한다
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => {
          const el = mapEl.current;
          if (el && el.clientWidth > 0) { map.setSize?.(new nm.Size(el.clientWidth, el.clientHeight)); map.setCenter(center); }
        });
        ro.observe(mapEl.current);
        objs.push({ destroy: () => ro.disconnect() });
      }
      const css = getComputedStyle(mapEl.current);
      const c = KIND_COLOR[d.kind];
      if (d.polygon && d.polygon.length > 3) {
        objs.push(new nm.Polygon({
          map, clickable: false, paths: [d.polygon.map(([lng, lat]) => new nm.LatLng(lat, lng))],
          fillColor: css.getPropertyValue(`--${c}-200`).trim(), fillOpacity: 0.85,
          strokeColor: css.getPropertyValue(`--${c}-600`).trim(), strokeWeight: 2, strokeOpacity: 1,
        }));
      }
      if (d.lastDeal) {
        const html = `<span class="o-pin-btn" aria-hidden="true"><span class="o-pin ${d.kind} sel"><span class="band">${KIND_SHORT[d.kind]} · ${ymPin(d.lastDeal.ym) ?? ''}</span><span class="amt">${won(d.lastDeal.amount) ?? ''}</span><span class="tail"></span></span></span>`;
        objs.push(new nm.Marker({ map, position: center, clickable: false, icon: { content: html, anchor: new nm.Point(0, 0) } }));
      }
    }).catch(() => { if (!dead) setFailed(true); });
    return () => { dead = true; for (const o of objs) o?.destroy?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.id]);

  if (failed) return <Thumb url={null} size={28} className="wide" caption={UI.list.photoAlt} />;
  const caption = mode === 'pano' ? (pano.date ? M.panoAt(pano.date) : M.panoCaption) : M.map;
  return (
    <>
      <div className="o-media" data-pano={pano.state} data-mode={mode} role="img" aria-label={mode === 'pano' ? M.panoCaption : UI.list.mapAlt}>
        {/* 파노라마는 지도 아래 층에 깔아 두고, 50m 안에서 잡히면 지도를 걷어낸다 */}
        {/* 네이버 지도·파노라마는 담는 칸에 position: relative 를 덮어쓴다. 그래서 겉 칸으로 겹쳐 놓고 안쪽 칸을 넘긴다 */}
        <div className="o-media-layer" style={{ zIndex: 1, pointerEvents: mode === 'pano' ? 'auto' : 'none' }}>
          <div ref={panoEl} style={{ width: '100%', height: '100%' }} />
        </div>
        <div className="o-media-layer" style={{ zIndex: 2, visibility: mode === 'map' ? 'visible' : 'hidden' }}>
          <div ref={mapEl} style={{ width: '100%', height: '100%' }} />
        </div>
        {found && (
          <span className="o-seg o-media-toggle" role="group" aria-label={`${M.pano} ${M.map}`}>
            <button type="button" aria-pressed={mode === 'pano'} onClick={() => setPicked('pano')}>{M.pano}</button>
            <button type="button" aria-pressed={mode === 'map'} onClick={() => setPicked('map')}>{M.map}</button>
          </span>
        )}
      </div>
      <p className="o-xs o-mf" style={{ marginTop: 6 }}>{caption}</p>
    </>
  );
}
