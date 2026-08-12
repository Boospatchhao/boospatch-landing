"use client";

/**
 * 시군구 온도 지도 — 선택 시도의 시군구 폴리곤(GeoJSON + d3-geo)
 * 값은 data.ts `sigunguValue`로 결정론적 생성 → 우측 랭킹과 동일 소스 공유.
 * onDrill(name): 시군구 클릭 시 읍면동 레벨로 드릴.
 */
import { useMemo, useRef, useState } from "react";
import { geoMercator, geoPath, geoCentroid } from "d3-geo";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import { heat, heatColor, fmtMetric, sigunguValue, METRICS, type MetricKey } from "@/lib/landing/data";

const W = 400, H = 460, PAD = 18;

export default function SigunguMap({
  fc, sidoKey, metric, onDrill,
}: {
  fc: FeatureCollection;
  sidoKey: string;
  metric: MetricKey;
  onDrill: (name: string) => void;
}) {
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const M = METRICS[metric];

  const paths = useMemo(() => {
    /* 투영 맞춤: 원거리 섬(울릉군·옹진군 등 이상치)을 bounds 계산에서 제외해
       본토를 중앙에 크게 배치. 섬은 렌더는 하되(뷰박스 밖은 svg가 클립) 경계엔 미반영. */
    const feats = fc.features;
    const cents = feats.map((f) => geoCentroid(f as Feature));
    const mid = (arr: number[]) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
    const mLon = mid(cents.map((c) => c[0]));
    const mLat = mid(cents.map((c) => c[1]));
    const dists = cents.map((c) => Math.hypot(c[0] - mLon, c[1] - mLat));
    const mDist = mid(dists) || 0.0001;
    const cutoff = mDist * 3 + 0.05; // 본토 대비 3배 이상 떨어진 섬만 제외
    const keep = feats.filter((_, i) => feats.length <= 4 || dists[i] <= cutoff);
    const fitFc = { type: "FeatureCollection", features: keep.length ? keep : feats } as FeatureCollection;

    const proj = geoMercator().fitExtent([[PAD, PAD], [W - PAD, H - PAD]], fitFc);
    const pathGen = geoPath(proj);
    return feats.map((f: Feature<Geometry>) => {
      const name = (f.properties?.name as string) || "";
      const val = sigunguValue(sidoKey, name, metric);
      const c = pathGen.centroid(f);
      const inView = c[0] >= 0 && c[0] <= W && c[1] >= 0 && c[1] <= H; // 라벨은 뷰 안에서만
      return { d: pathGen(f) || "", name, val, cx: c[0], cy: c[1], inView };
    });
  }, [fc, sidoKey, metric]);

  return (
    <div ref={boxRef} style={{ width: "100%", position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block" }}>
        {paths.map((p) => {
          const h = heat(metric, p.val);
          const dark = Math.abs(h) > 0.62;
          return (
            <g
              key={p.name}
              style={{ cursor: "pointer" }}
              onClick={() => onDrill(p.name)}
              onMouseEnter={(e) => {
                const box = boxRef.current;
                if (!box) return;
                const rect = box.getBoundingClientRect();
                setTip({ x: e.clientX - rect.left, y: e.clientY - rect.top, text: `${p.name} · ${fmtMetric(metric, p.val)}${M.unit}` });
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
              <path d={p.d} fill={heatColor(h)} stroke="#ffffff" strokeWidth={0.9} strokeLinejoin="round" />
              {p.inView && (
                <>
                  <text
                    x={p.cx} y={p.cy - 4} textAnchor="middle" dominantBaseline="middle"
                    fontSize={8.5} fontWeight={700} fill={dark ? "#fff" : "#31353a"}
                    fontFamily="Pretendard Variable"
                    style={{ pointerEvents: "none", paintOrder: "stroke" }}
                    stroke={dark ? "rgba(0,0,0,.18)" : "rgba(255,255,255,.7)"} strokeWidth={2}
                  >
                    {p.name}
                  </text>
                  <text
                    x={p.cx} y={p.cy + 6} textAnchor="middle" dominantBaseline="middle"
                    fontSize={7.5} fontWeight={800}
                    fill={dark ? "rgba(255,255,255,.95)" : h >= 0 ? "#ec432c" : "#2f6fe0"}
                    fontFamily="Pretendard Variable"
                    style={{ pointerEvents: "none", paintOrder: "stroke" }}
                    stroke={dark ? "rgba(0,0,0,.18)" : "rgba(255,255,255,.72)"} strokeWidth={2}
                  >
                    {fmtMetric(metric, p.val)}{M.unit}
                  </text>
                </>
              )}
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
