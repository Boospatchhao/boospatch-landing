'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useCallback, useEffect, useRef, useState } from 'react';
import { loadNaverMaps, NAVER_MAP_CLIENT_ID } from '../_lib/naverMap';
import { BIZ_TYPE, COPY, MAP } from '../_lib/constants';
import { ppyShort } from '../_lib/format';
import { APT_BADGES } from '../_mock/zones';
import type { Bbox } from '../_lib/api';
import type { Zone, ZoneTrade } from '../_lib/types';

interface Props {
  zones: Zone[];
  tradesByZone: Record<string, ZoneTrade[]>;
  hoverId: string | null;
  cad: boolean;
  loading: boolean;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
  onBboxChange: (b: Bbox) => void;
  /** 확대/축소·이동을 상위에서 쓰기 위한 핸들 */
  onReady: (api: {
    zoomIn: () => void;
    zoomOut: () => void;
    panTo: (lat: number, lng: number, zoom?: number) => void;
  }) => void;
}

/** 폴리곤 스타일은 boundary_kind 에서 파생 — estimated 를 실선으로 그리는 경로가 존재하지 않는다 */
function polygonStyle(zone: Zone, hovered: boolean) {
  const color = BIZ_TYPE[zone.biz_type].color;
  return {
    strokeColor: color,
    strokeOpacity: 1,
    strokeWeight: hovered ? 3 : MAP.strokeWeight,
    strokeStyle: zone.boundary_kind === 'estimated' ? ('shortdash' as const) : ('solid' as const),
    fillColor: color,
    fillOpacity: hovered ? MAP.fillOpacityHover : MAP.fillOpacity,
  };
}

/** 마커 HTML — 앵커(0,0) + translate(-50%,-50%) 로 좌표 중심 정렬 */
function centeredContent(inner: string) {
  return `<div style="transform:translate(-50%,-50%);display:inline-block">${inner}</div>`;
}

export default function RedevMap({
  zones, tradesByZone, hoverId, cad, loading, onHover, onSelect, onBboxChange, onReady,
}: Props) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const polysRef = useRef<Map<string, any>>(new Map());
  const labelsRef = useRef<Map<string, any>>(new Map());
  const dotsRef = useRef<Map<string, any>>(new Map());
  const badgesRef = useRef<any[]>([]);
  const tipRef = useRef<any>(null);
  const cadRef = useRef<any>(null);
  // 현재 보이는 구역의 도트 키 — 줌 규칙이 필터로 숨긴 도트를 되살리면 안 된다
  const visibleDotKeys = useRef<Set<string>>(new Set());
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [ready, setReady] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  /* 최신 콜백을 오버레이 리스너에서 안전하게 참조 */
  const cb = useRef({ onHover, onSelect, onBboxChange });
  cb.current = { onHover, onSelect, onBboxChange };

  /* ── 줌 규칙: 도트=고배율만, 아파트 배지=중배율부터, 라벨 칩=항상 ────── */
  const applyZoomRules = useCallback((map: any) => {
    if (!map) return;
    const z = map.getZoom();
    dotsRef.current.forEach((ov, key) => {
      const show = z >= MAP.dotMinZoom && visibleDotKeys.current.has(key);
      ov.setMap(show ? map : null);
    });
    badgesRef.current.forEach((ov) => ov.setMap(z >= MAP.aptBadgeMinZoom ? map : null));
    if (z < MAP.dotMinZoom && tipRef.current) tipRef.current.setMap(null);
  }, []);

  /* ── 지도 초기화 ────────────────────────────────────────────────────── */
  useEffect(() => {
    let alive = true;
    if (!NAVER_MAP_CLIENT_ID) { setErr(COPY.mapKeyMissing); return; }

    loadNaverMaps().then(() => {
      if (!alive || !boxRef.current || mapRef.current) return;
      const naver = window.naver;
      const map = new naver.maps.Map(boxRef.current, {
        center: new naver.maps.LatLng(MAP.center.lat, MAP.center.lng),
        zoom: MAP.zoom,
        zoomControl: false,
        mapDataControl: false,
        scaleControl: false,
        logoControlOptions: { position: naver.maps.Position.BOTTOM_RIGHT },
      });
      mapRef.current = map;

      // 실거래 도트 툴팁 (단일 마커 재사용)
      tipRef.current = new naver.maps.Marker({
        position: new naver.maps.LatLng(MAP.center.lat, MAP.center.lng),
        icon: { content: '<div class="rv-dot-tip"></div>', anchor: new naver.maps.Point(-12, 34) },
        clickable: false,
        zIndex: 200,
      });

      const emitBbox = () => {
        const b = map.getBounds();
        const sw = b.getSW ? b.getSW() : b.getMin();
        const ne = b.getNE ? b.getNE() : b.getMax();
        cb.current.onBboxChange({ swLng: sw.lng(), swLat: sw.lat(), neLng: ne.lng(), neLat: ne.lat() });
      };
      naver.maps.Event.addListener(map, 'idle', () => {
        if (idleTimer.current) clearTimeout(idleTimer.current);
        idleTimer.current = setTimeout(emitBbox, MAP.idleDebounceMs);
      });
      naver.maps.Event.addListener(map, 'zoom_changed', () => applyZoomRules(map));
      naver.maps.Event.addListener(map, 'click', () => { if (tipRef.current) tipRef.current.setMap(null); });

      onReady({
        zoomIn: () => map.setZoom(map.getZoom() + 1, true),
        zoomOut: () => map.setZoom(map.getZoom() - 1, true),
        panTo: (lat, lng, zoom) => {
          if (zoom !== undefined) map.setZoom(zoom, true);
          map.panTo(new naver.maps.LatLng(lat, lng));
        },
      });

      setReady(true);
      emitBbox();
    }).catch((e: Error) => {
      if (!alive) return;
      setErr(e.message === 'NAVER_MAP_KEY_MISSING' ? COPY.mapKeyMissing : COPY.mapLoadFailed);
    });

    return () => { alive = false; };
  }, [onReady, applyZoomRules]);

  /* ── 구역 폴리곤 + 라벨 칩 (인스턴스 유지 · setMap 토글) ─────────────── */
  useEffect(() => {
    if (!ready) return;
    const naver = window.naver;
    const map = mapRef.current;
    const visible = new Set(zones.map((z) => z.zone_id));

    zones.forEach((zone) => {
      const id = zone.zone_id;
      const color = BIZ_TYPE[zone.biz_type].color;

      if (!polysRef.current.has(id)) {
        const paths = zone.geom_geojson.coordinates.map((ringCoords) =>
          ringCoords.map(([lng, lat]) => new naver.maps.LatLng(lat, lng)),
        );
        const poly = new naver.maps.Polygon({ paths, clickable: true, ...polygonStyle(zone, false) });
        naver.maps.Event.addListener(poly, 'mouseover', () => cb.current.onHover(id));
        naver.maps.Event.addListener(poly, 'mouseout', () => cb.current.onHover(null));
        naver.maps.Event.addListener(poly, 'click', () => cb.current.onSelect(id));
        polysRef.current.set(id, poly);

        const sub = zone.progress.current_status.label
          + (zone.boundary_kind === 'estimated' ? ` · ${COPY.estBoundary}` : '');
        const label = new naver.maps.Marker({
          position: new naver.maps.LatLng(zone.centroid[0], zone.centroid[1]),
          icon: {
            content: centeredContent(
              `<div class="rv-zone-label">`
              + `<div class="rv-zl-head" style="background:${color}">${zone.name}</div>`
              + `<div class="rv-zl-sub">${sub}</div>`
              + `</div>`,
            ),
            anchor: new naver.maps.Point(0, 0),
          },
          zIndex: 100,
        });
        naver.maps.Event.addListener(label, 'click', () => cb.current.onSelect(id));
        naver.maps.Event.addListener(label, 'mouseover', () => cb.current.onHover(id));
        naver.maps.Event.addListener(label, 'mouseout', () => cb.current.onHover(null));
        labelsRef.current.set(id, label);
      }
      polysRef.current.get(id).setMap(map);
      labelsRef.current.get(id).setMap(map);
    });

    polysRef.current.forEach((poly, id) => { if (!visible.has(id)) poly.setMap(null); });
    labelsRef.current.forEach((ov, id) => { if (!visible.has(id)) ov.setMap(null); });
  }, [ready, zones]);

  /* ── 호버 연동 (리스트 카드 ↔ 폴리곤) ───────────────────────────────── */
  useEffect(() => {
    if (!ready) return;
    zones.forEach((zone) => {
      const poly = polysRef.current.get(zone.zone_id);
      if (poly) poly.setOptions(polygonStyle(zone, hoverId === zone.zone_id));
    });
  }, [ready, zones, hoverId]);

  /* ── 실거래 도트 ────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!ready) return;
    const naver = window.naver;
    const map = mapRef.current;
    const alive = new Set<string>();

    zones.forEach((zone) => {
      (tradesByZone[zone.zone_id] ?? []).forEach((tr, i) => {
        const key = `${zone.zone_id}:${i}`;
        alive.add(key);
        if (dotsRef.current.has(key)) return;

        const pos = new naver.maps.LatLng(tr.parcel_centroid[0], tr.parcel_centroid[1]);
        const dot = new naver.maps.Marker({
          position: pos,
          icon: {
            content: centeredContent('<div class="rv-trade-dot rv-dot"></div>'),
            anchor: new naver.maps.Point(0, 0),
          },
          zIndex: 50,
        });
        naver.maps.Event.addListener(dot, 'mouseover', () => {
          tipRef.current.setIcon({
            content:
              `<div class="rv-dot-tip"><b>${tr.price_100m}억</b>`
              + `<i> · ${tr.t}${tr.is_zone_estimated ? ' · 구역 내 추정' : ''} · 대지평당 </i>`
              + `<b>${ppyShort(tr.land_ppy_10k)}</b></div>`,
            anchor: new naver.maps.Point(-12, 34),
          });
          tipRef.current.setPosition(pos);
          tipRef.current.setMap(map);
        });
        naver.maps.Event.addListener(dot, 'mouseout', () => tipRef.current.setMap(null));
        dotsRef.current.set(key, dot);
      });
    });

    visibleDotKeys.current = alive;
    dotsRef.current.forEach((ov, key) => { if (!alive.has(key)) ov.setMap(null); });
    applyZoomRules(map);
  }, [ready, zones, tradesByZone, applyZoomRules]);

  /* ── 인근 아파트 가격 배지 ──────────────────────────────────────────── */
  useEffect(() => {
    if (!ready || badgesRef.current.length) return;
    const naver = window.naver;
    badgesRef.current = APT_BADGES.map((b) => new naver.maps.Marker({
      position: new naver.maps.LatLng(b.lat, b.lng),
      icon: {
        content: centeredContent(
          `<div class="rv-apt-badge num" title="${b.name}"><span>${b.ty}</span> ${b.price}</div>`,
        ),
        anchor: new naver.maps.Point(0, 0),
      },
      zIndex: 30,
    }));
    applyZoomRules(mapRef.current);
  }, [ready, applyZoomRules]);

  /* ── 지적편집도 ─────────────────────────────────────────────────────── */
  useEffect(() => {
    if (!ready) return;
    const naver = window.naver;
    if (!cadRef.current) cadRef.current = new naver.maps.CadastralLayer();
    cadRef.current.setMap(cad ? mapRef.current : null);
  }, [ready, cad]);

  return (
    <>
      <div ref={boxRef} style={{ position: 'absolute', inset: 0, background: '#eef1f5' }} />

      {(loading || !ready || err) && (
        <div style={{ position: 'absolute', inset: 0, background: '#eef1f5', zIndex: 4 }}>
          {[{ l: '22%', t: '25%' }, { l: '58%', t: '18%' }, { l: '36%', t: '62%' }].map((p, i) => (
            <div key={i} className="rv-skel-map" style={{
              position: 'absolute', left: p.l, top: p.t, transform: 'translateX(-50%)', width: 110, height: 44,
            }} />
          ))}
          <div style={{
            position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)',
            fontSize: 15, color: 'var(--fg-3)', textAlign: 'center', padding: '0 24px', lineHeight: 1.6,
          }}>{err ?? COPY.mapLoading}</div>
        </div>
      )}
    </>
  );
}
