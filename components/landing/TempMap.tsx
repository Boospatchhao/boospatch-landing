"use client";

/**
 * 전국 시장 온도 지도 — 실제 대한민국 시도 폴리곤 (TopoJSON + d3-geo)
 * 기획서 §2-3 온도 시맨틱: 뜨거움=레드, 차가움=블루 (발산 스케일)
 * 성능: sido.json(216KB) 1회 로드 후 캐시. 시군구 이하 드릴은 상위(MarketTab)에서 타일로 표현.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { geoMercator, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { SIDO, SIDO_FULL_TO_SHORT, heat, heatColor, fmtMetric, METRICS, type MetricKey } from "@/lib/landing/data";

let _cache: FeatureCollection | null = null;

export default function TempMap({ metric, onDrill }: { metric: MetricKey; onDrill: (sidoName: string) => void }) {
  const [fc, setFc] = useState<FeatureCollection | null>(_cache);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (_cache) { setFc(_cache); return; }
    let alive = true;
    fetch("/geo/sido.json")
      .then((r) => r.json())
      .then((topo: Topology) => {
        const objName = Object.keys(topo.objects)[0];
        const geo = feature(topo, topo.objects[objName] as GeometryCollection) as FeatureCollection;
        _cache = geo;
        if (alive) setFc(geo);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const W = 400, H = 460;
  const { paths } = useMemo(() => {
    if (!fc) return { paths: [] as { d: string; short: string; val: number; cx: number; cy: number }[] };
    const proj = geoMercator().fitSize([W, H], fc);
    const pathGen = geoPath(proj);
    const out = fc.features.map((f: Feature<Geometry>) => {
      const full = (f.properties?.name as string) || "";
      const short = SIDO_FULL_TO_SHORT[full] || full;
      const sido = SIDO.find((s) => s.name === short);
      const val = sido ? sido[metric] : 0;
      const c = pathGen.centroid(f);
      return { d: pathGen(f) || "", short, val, cx: c[0], cy: c[1] };
    });
    return { paths: out };
  }, [fc, metric]);

  const M = METRICS[metric];

  if (!fc) {
    return <div className="skel" style={{ width: "100%", aspectRatio: `${W} / ${H}`, borderRadius: 12 }} />;
  }

  return (
    <div ref={boxRef} style={{ width: "100%", position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block" }}>
        {paths.map((p) => {
          const h = heat(metric, p.val);
          const dark = Math.abs(h) > 0.62;
          return (
            <g
              key={p.short}
              style={{ cursor: "pointer" }}
              onClick={() => onDrill(p.short)}
              onMouseEnter={(e) => {
                const box = boxRef.current;
                if (!box) return;
                const rect = box.getBoundingClientRect();
                setTip({ x: e.clientX - rect.left, y: e.clientY - rect.top, text: `${p.short} · ${fmtMetric(metric, p.val)}${M.unit}` });
                (e.currentTarget.firstChild as SVGPathElement)?.setAttribute("stroke", "#1a1e23");
                (e.currentTarget.firstChild as SVGPathElement)?.setAttribute("stroke-width", "1.8");
              }}
              onMouseMove={(e) => {
                const box = boxRef.current;
                if (!box) return;
                const rect = box.getBoundingClientRect();
                setTip((t) => (t ? { ...t, x: e.clientX - rect.left, y: e.clientY - rect.top } : t));
              }}
              onMouseLeave={(e) => {
                setTip(null);
                (e.currentTarget.firstChild as SVGPathElement)?.setAttribute("stroke", "#ffffff");
                (e.currentTarget.firstChild as SVGPathElement)?.setAttribute("stroke-width", "0.8");
              }}
            >
              <path d={p.d} fill={heatColor(h)} stroke="#ffffff" strokeWidth={0.8} />
              <text x={p.cx} y={p.cy - 1} textAnchor="middle" fontSize={9} fontWeight={700} fill={dark ? "#fff" : "#31353a"} fontFamily="Pretendard Variable" style={{ pointerEvents: "none" }}>
                {p.short}
              </text>
              <text x={p.cx} y={p.cy + 10} textAnchor="middle" fontSize={7.5} fontWeight={700} fill={dark ? "rgba(255,255,255,.92)" : h >= 0 ? "#ec432c" : "#2f6fe0"} fontFamily="Pretendard Variable" style={{ pointerEvents: "none" }}>
                {fmtMetric(metric, p.val)}{M.unit}
              </text>
            </g>
          );
        })}
      </svg>
      {tip && (
        <div
          style={{
            position: "absolute", left: tip.x, top: tip.y, transform: "translate(-50%,-130%)", pointerEvents: "none",
            background: "#1a1e23", color: "#fff", borderRadius: 8, padding: "6px 10px", fontSize: 11, whiteSpace: "nowrap", zIndex: 5,
          }}
          dangerouslySetInnerHTML={{ __html: tip.text.replace(/^([^·]+)·/, "<b>$1</b>·") }}
        />
      )}
    </div>
  );
}
