'use client';
/* ==========================================================================
   건물 상세 머리 (16:9) — 사진이 없으면 지도
   · 관리자가 올린 대표 사진 → 없으면 움직이지 않는 작은 지도(건물 영역 {c}-200 채움 + {c}-600 2px, 선택 상태 핀)
     → 지도도 못 불러오면 건물 아이콘 자리
   · 오른쪽 위 "지도 / 거리뷰" 토글. 거리뷰는 네이버 지도 JS 의 파노라마로, 건물 50m 안 가장 가까운 지점에서
     건물 쪽을 바라보게 띄운다. 50m 안에 없으면 토글을 숨긴다
   · 거리뷰·지도 화면을 캡처하거나 저장하는 코드는 없다. 띄우기만 한다
   · 네이버 지도 가이드에 따라 기능 이름은 '거리뷰'로 쓴다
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
/** 파노라마 촬영 시기 (SDK 가 주는 경우만): 'YYYY-MM' 비슷한 값 → '2024년 5월' */
function photoDate(p: any): string | null {
  for (const fn of ['getPhotodate', 'getPhotoDate', 'getPanoDate']) {
    const v = typeof p?.[fn] === 'function' ? p[fn]() : null;
    const m = v ? /(\d{4})\D?(\d{1,2})/.exec(String(v)) : null;
    if (m) return `${m[1]}년 ${Number(m[2])}월`;
  }
  return null;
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
  const [pano, setPano] = useState<{ date: string | null } | null>(null);   // null: 아직 모르거나 50m 안에 없음
  const [mode, setMode] = useState<'map' | 'pano'>('map');
  const [panoState, setPanoState] = useState('wait');   // 검사용: wait | ok | far:<m> | error | none
  const panoObj = useRef<any>(null);
  // 숨긴 채 만든 거리뷰는 보이게 바꿀 때 크기를 다시 알려 줘야 그려진다
  useEffect(() => {
    if (mode !== 'pano' || !panoObj.current || !panoEl.current) return;
    const nm = window.naver?.maps;
    const el = panoEl.current;
    panoObj.current.setSize?.(new nm.Size(el.clientWidth, el.clientHeight));
    nm?.Event?.trigger?.(panoObj.current, 'resize');
  }, [mode]);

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
      // 거리뷰 부분 모듈(maps-panorama.js)은 지도 스크립트보다 늦게 올라온다. 올라올 때까지 기다린다 (최대 8초)
      const waitPano = (left: number) => {
        if (dead) return;
        if (nm.Panorama) openPano();
        else if (left > 0) objs.push({ destroy: clearTimeout.bind(null, setTimeout(() => waitPano(left - 1), 200)) });
        else setPanoState('none');
      };
      waitPano(40);
      // 거리뷰: 건물 좌표로 열어 보고, 잡힌 지점이 50m 안이면 토글을 보여준다
      function openPano() {
      if (panoEl.current) {
        const p = new nm.Panorama(panoEl.current, { position: center, pov: { pan: 0, tilt: 0, fov: 100 }, logoControl: true, zoomControl: false, aroundControl: false });
        objs.push(p);
        panoObj.current = p;
        let found = false, status = '';
        const check = () => {
          if (dead || found) return;
          if (status === 'ERROR') { setPanoState('error'); return; }   // 거리뷰가 없다고 알려 오면 토글을 숨긴다
          const pos = p.getPosition?.();
          if (!pos || (typeof p.getPanoId === 'function' && !p.getPanoId())) return;
          const at: [number, number] = [pos.lat(), pos.lng()];
          const m = distM(at, [d.lat, d.lng]);
          if (m > PANO_MAX_M) { setPanoState(`far:${Math.round(m)}`); return; }
          setPanoState('ok');
          found = true;
          p.setPov?.({ pan: bearing(at, [d.lat, d.lng]), tilt: 5, fov: 100 });
          setPano({ date: photoDate(p) });
        };
        // 거리뷰가 잡혔다는 알림이 빠지는 경우가 있어 조금 뒤에 한 번 더 직접 본다
        nm.Event.addListener(p, 'pano_status', (st: string) => { status = st; if (st === 'OK') check(); });
        nm.Event.addListener(p, 'pano_changed', check);
        objs.push({ destroy: () => timers.forEach(clearTimeout) });
        const timers = [setTimeout(check, 2000), setTimeout(check, 5000)];
      }
      }
    }).catch(() => { if (!dead) setFailed(true); });
    return () => { dead = true; for (const o of objs) o?.destroy?.(); };
    // 건물이 바뀔 때만 다시 만든다 (상세 객체가 새로 와도 같은 건물이면 거리뷰를 다시 찾지 않는다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.id]);

  if (failed) return <Thumb url={null} size={28} className="wide" caption={UI.list.photoAlt} />;
  const caption = mode === 'pano' ? (pano?.date ? M.panoAt(pano.date) : M.pano) : M.map;
  return (
    <>
      <div className="o-media" data-pano={panoState} role="img" aria-label={mode === 'pano' ? M.pano : UI.list.mapAlt}>
        {/* 거리뷰는 지도 아래 층에 깔아 처음부터 그려 두고, 토글하면 지도를 걷어낸다 */}
        {/* 네이버 지도·거리뷰는 담는 칸에 position: relative 를 덮어쓴다. 그래서 겉 칸으로 겹쳐 놓고 안쪽 칸을 넘긴다 */}
        <div className="o-media-layer" style={{ zIndex: 1, pointerEvents: mode === 'pano' ? 'auto' : 'none' }}>
          <div ref={panoEl} style={{ width: '100%', height: '100%' }} />
        </div>
        <div className="o-media-layer" style={{ zIndex: 2, visibility: mode === 'map' ? 'visible' : 'hidden' }}>
          <div ref={mapEl} style={{ width: '100%', height: '100%' }} />
        </div>
        {pano && (
          <span className="o-seg o-media-toggle" role="group" aria-label={`${M.map} ${M.pano}`}>
            <button type="button" aria-pressed={mode === 'map'} onClick={() => setMode('map')}>{M.map}</button>
            <button type="button" aria-pressed={mode === 'pano'} onClick={() => setMode('pano')}>{M.pano}</button>
          </span>
        )}
      </div>
      <p className="o-xs o-mf" style={{ marginTop: 6 }}>{caption}</p>
    </>
  );
}
