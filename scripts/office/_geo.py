# -*- coding: utf-8 -*-
"""도형 계산과 행정구역 조회 (VWorld). 수집기끼리 공유하는 순수 함수."""
from __future__ import annotations

import json
import math
import urllib.parse

from ._common import VWORLD, VWORLD_REFERER, cached, env_key


def outer_ring(geom: dict) -> list[list[float]]:
    """GeoJSON Polygon/MultiPolygon 에서 가장 큰 바깥 고리"""
    c = geom.get("coordinates") or []
    if geom.get("type") == "Polygon":
        return c[0] if c else []
    if geom.get("type") == "MultiPolygon":
        rings = [p[0] for p in c if p]
        return max(rings, key=lambda r: abs(ring_area_m2(r))) if rings else []
    return []


def geom_area_m2(geom: dict) -> float:
    """구멍을 뺀 전체 면적(㎡)"""
    c = geom.get("coordinates") or []
    polys = [c] if geom.get("type") == "Polygon" else (c if geom.get("type") == "MultiPolygon" else [])
    total = 0.0
    for poly in polys:
        if not poly:
            continue
        total += abs(ring_area_m2(poly[0])) - sum(abs(ring_area_m2(h)) for h in poly[1:])
    return total


def ring_area_m2(ring: list[list[float]]) -> float:
    """경위도 고리의 면적. 필지 크기에서는 평면 근사 오차가 0.1% 아래다"""
    if len(ring) < 4:
        return 0.0
    lat0 = math.radians(sum(p[1] for p in ring) / len(ring))
    mx = 111_412.84 * math.cos(lat0) - 93.5 * math.cos(3 * lat0)
    my = 111_132.92 - 559.82 * math.cos(2 * lat0)
    ox, oy = ring[0][0], ring[0][1]
    s = 0.0
    for i in range(len(ring) - 1):
        x0, y0 = (ring[i][0] - ox) * mx, (ring[i][1] - oy) * my
        x1, y1 = (ring[i + 1][0] - ox) * mx, (ring[i + 1][1] - oy) * my
        s += x0 * y1 - x1 * y0
    return s / 2


def ring_centroid(ring: list[list[float]]) -> tuple[float, float]:
    """(lat, lng). 면적 가중 중심, 퇴화하면 꼭짓점 평균.

    첫 꼭짓점을 원점으로 옮겨서 계산한다 — 경도 127 근처 값을 그대로 곱하면
    자릿수가 모자라 중심이 수십 m 씩 어긋난다.
    """
    if not ring:
        return 0.0, 0.0
    ox, oy = ring[0][0], ring[0][1]
    a = cx = cy = 0.0
    for i in range(len(ring) - 1):
        x0, y0 = ring[i][0] - ox, ring[i][1] - oy
        x1, y1 = ring[i + 1][0] - ox, ring[i + 1][1] - oy
        f = x0 * y1 - x1 * y0
        a += f
        cx += (x0 + x1) * f
        cy += (y0 + y1) * f
    if abs(a) < 1e-18:
        n = len(ring)
        return sum(p[1] for p in ring) / n, sum(p[0] for p in ring) / n
    return oy + cy / (3 * a), ox + cx / (3 * a)


def round_ring(ring: list[list[float]]) -> list[list[float]]:
    return [[round(p[0], 6), round(p[1], 6)] for p in ring]


def vworld_data(raw, layer: str, attr_filter: str, *, geometry: bool, cache_key: str,
                max_age_days: float | None = None, geom_filter: str | None = None) -> tuple[list[dict], str]:
    """VWorld 데이터 API 를 끝 페이지까지 읽는다. (features, 실패사유)"""
    key = env_key("VWORLD_API_KEY")
    feats: list[dict] = []
    page = 1
    while True:
        url = (f"{VWORLD}/req/data?service=data&request=GetFeature&data={layer}&format=json&size=1000"
               f"&page={page}&geometry={'true' if geometry else 'false'}"
               f"&attrFilter={urllib.parse.quote(attr_filter)}"
               + (f"&geomFilter={urllib.parse.quote(geom_filter)}" if geom_filter else "")
               + f"&domain=localhost&key={key}")
        body, err = cached(raw, f"vworld_{layer}", f"{cache_key}:{page}", url, quota="vworld",
                           referer=VWORLD_REFERER, max_age_days=max_age_days,
                           ok=lambda b: '"status" : "OK"' in b or '"status" : "NOT_FOUND"' in b)
        if err:
            return feats, err
        r = json.loads(body)["response"]
        if r.get("status") != "OK":
            return feats, ""
        feats += r["result"]["featureCollection"]["features"]
        if page >= int(r.get("page", {}).get("total", 1)):
            return feats, ""
        page += 1


def dongs_of_gu(raw, gu: str) -> list[dict]:
    """법정동 목록: code(10자리), name, lat, lng"""
    feats, err = vworld_data(raw, "LT_C_ADEMD_INFO", f"emd_cd:like:{gu}", geometry=True,
                             cache_key=f"emd:{gu}")
    if err:
        raise RuntimeError(f"법정동 조회 실패 {gu}: {err}")
    out = []
    for f in feats:
        p = f["properties"]
        ring = outer_ring(f.get("geometry") or {})
        lat, lng = ring_centroid(ring) if ring else (None, None)
        out.append({"code": p["emd_cd"] + "00", "name": p["emd_kor_nm"], "lat": lat, "lng": lng,
                    "ring": thin_ring(ring)})
    return out


def thin_ring(ring: list[list[float]], max_points: int = 240) -> list[list[float]]:
    """경계 고리를 듬성듬성 남긴다 (좌표가 어느 동인지 판정하는 용도라 정밀할 필요가 없다)"""
    if len(ring) <= max_points:
        return [[round(p[0], 5), round(p[1], 5)] for p in ring]
    step = len(ring) / max_points
    out = [ring[int(i * step)] for i in range(max_points)]
    out.append(out[0])
    return [[round(p[0], 5), round(p[1], 5)] for p in out]


def gu_centroids(raw) -> dict[str, tuple[float, float]]:
    feats, err = vworld_data(raw, "LT_C_ADSIGG_INFO", "sig_cd:like:11", geometry=True, cache_key="sig:11")
    if err:
        raise RuntimeError(f"시군구 조회 실패: {err}")
    out = {}
    for f in feats:
        ring = outer_ring(f.get("geometry") or {})
        if ring:
            out[f["properties"]["sig_cd"]] = ring_centroid(ring)
    return out
