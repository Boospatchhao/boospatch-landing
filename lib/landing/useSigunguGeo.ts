"use client";

/**
 * 시군구 GeoJSON 로더 훅 — 시도 short name → /geo/sigungu/{code}.json (FeatureCollection)
 * code 매핑은 SIDO_GEO 사용. 로드 후 모듈 캐시(_cache)에 저장하여 재드릴 시 즉시 반환.
 */
import { useEffect, useState } from "react";
import type { FeatureCollection } from "geojson";
import { SIDO_GEO } from "./data";

const _cache: Record<string, FeatureCollection> = {};

export function useSigunguGeo(sidoName: string | null): FeatureCollection | null {
  const code = sidoName ? SIDO_GEO[sidoName]?.code ?? null : null;
  const [fc, setFc] = useState<FeatureCollection | null>(code && _cache[code] ? _cache[code] : null);

  useEffect(() => {
    if (!code) { setFc(null); return; }
    if (_cache[code]) { setFc(_cache[code]); return; }
    let alive = true;
    setFc(null);
    fetch(`/geo/sigungu/${code}.json`)
      .then((r) => r.json())
      .then((geo: FeatureCollection) => {
        _cache[code] = geo;
        if (alive) setFc(geo);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [code]);

  return code ? fc : null;
}
