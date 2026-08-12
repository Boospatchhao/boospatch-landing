# -*- coding: utf-8 -*-
"""
구역 내 실거래 수집 → app/redev/_data/trades.json
==================================================

zones.json 의 각 구역 폴리곤 안에 떨어지는 최근 12개월 실거래만 남긴다.

소스
  1) 국토교통부 실거래가 OpenAPI (공공데이터포털)   ← RTMS_API_KEY 필요
       연립·다세대 매매  /1613000/RTMSDataSvcRHTrade/getRTMSDataSvcRHTrade
       단독·다가구 매매  /1613000/RTMSDataSvcSHTrade/getRTMSDataSvcSHTrade
       토지 매매         /1613000/RTMSDataSvcLandTrade/getRTMSDataSvcLandTrade
     → 법정동 + 지번(본번-부번) + 계약일 + 거래금액 + 전용면적 + 건축년도. 좌표는 없다.

  2) 서울도시공간포털 UPIS 연속지적도 LP_PA_CBND (레이어 1, 898,489 필지)  ← 키 불필요
     → 구역 폴리곤 bbox 로 필지를 긁어 (지번 → 좌표·지목·공시지가·필지면적) 사전을 만든다.
       실거래의 지번을 이 사전에 붙여 parcel_centroid 를 얻는다. 클라 지오코딩 없음.

대지지분 (실측으로 확인한 사실)
  - 연립·다세대 응답에 **landAr(대지권면적)** 이 그대로 들어온다 → 건축물대장 없이 확보된다.
  - 단독·다가구는 plottageAr(대지면적)을 쓴다. 다만 **지번이 '6**' 처럼 마스킹**되어
    필지 정확 매칭이 불가하므로, 구역 안에서 본번 자릿수·앞자리가 맞는 후보에 붙이고
    is_zone_estimated=true 로 표시한다 (UI 는 '구역 내 추정' 라벨을 단다).

사용:
    # 키는 .env.local 의 RTMS_API_KEY 를 자동으로 읽는다 (환경변수가 있으면 우선)
    python scripts/redev/ingest_trades.py                # zones.json 전 구역
    python scripts/redev/ingest_trades.py --months 6
    python scripts/redev/ingest_trades.py --sgg 11590    # 특정 자치구만
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parents[2]
ZONES_JSON = ROOT / "app" / "redev" / "_data" / "zones.json"
OUT = ROOT / "app" / "redev" / "_data" / "trades.json"

def _load_env_key(name: str) -> str:
    """환경변수 우선, 없으면 .env.local 에서 읽는다"""
    v = os.environ.get(name, "")
    if v:
        return v
    envf = ROOT / ".env.local"
    if envf.exists():
        for line in envf.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, val = line.split("=", 1)
                if k.strip() == name:
                    return val.strip()
    return ""


RTMS_KEY = _load_env_key("RTMS_API_KEY")
# 포털이 주는 '일반 인증키'는 이미 URL 인코딩돼 있다. 이중 인코딩하면 인증 실패한다.
RTMS_KEY_Q = RTMS_KEY if "%" in RTMS_KEY else urllib.parse.quote(RTMS_KEY, safe="")
RTMS_BASE = "https://apis.data.go.kr/1613000"
RTMS_SVC = {
    "연립다세대": ("RTMSDataSvcRHTrade", "getRTMSDataSvcRHTrade"),
    "단독다가구": ("RTMSDataSvcSHTrade", "getRTMSDataSvcSHTrade"),
    # 토지 매매는 별도 활용신청이 필요하다. 미신청이면 자동으로 건너뛴다.
    "토지": ("RTMSDataSvcLandTrade", "getRTMSDataSvcLandTrade"),
}

PROXY = "https://urban.seoul.go.kr/proxy/proxy.jsp?"
ARC = "http://98.33.2.225:6080/arcgis/rest/services/UPIS/20200526_WFS/MapServer"
PARCEL_LAYER = 1

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36"
PY_PER_M2 = 0.3025  # 1㎡ = 0.3025평


def http(url: str, referer: str = "", timeout: int = 60) -> bytes:
    req = urllib.request.Request(url, headers={
        "User-Agent": UA, "Accept-Language": "ko-KR,ko;q=0.9",
        **({"Referer": referer} if referer else {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def arc(path: str, timeout: int = 180) -> dict:
    raw = http(PROXY + ARC + path, "https://urban.seoul.go.kr/view/map/mapPopup.html", timeout)
    return json.loads(raw.decode("utf-8", "replace"))


# ── 기하 유틸 ──────────────────────────────────────────────────────────
def bbox_of(ring: list[list[float]]) -> tuple[float, float, float, float]:
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return min(xs), min(ys), max(xs), max(ys)


def point_in_ring(x: float, y: float, ring: list[list[float]]) -> bool:
    inside = False
    n = len(ring)
    for i in range(n - 1):
        x0, y0 = ring[i]
        x1, y1 = ring[i + 1]
        if (y0 > y) != (y1 > y):
            xin = (x1 - x0) * (y - y0) / (y1 - y0) + x0
            if x < xin:
                inside = not inside
    return inside


def ring_centroid(ring: list[list[float]]) -> list[float]:
    n = len(ring)
    if n < 3:
        return [0.0, 0.0]
    a = cx = cy = 0.0
    for i in range(n - 1):
        x0, y0 = ring[i]
        x1, y1 = ring[i + 1]
        cr = x0 * y1 - x1 * y0
        a += cr
        cx += (x0 + x1) * cr
        cy += (y0 + y1) * cr
    if abs(a) < 1e-12:
        return [sum(p[1] for p in ring) / n, sum(p[0] for p in ring) / n]
    a *= 0.5
    return [round(cy / (6 * a), 6), round(cx / (6 * a), 6)]


# ── 연속지적도: 구역 bbox 안의 필지 사전 ────────────────────────────────
def parcels_in_bbox(bb: tuple[float, float, float, float]) -> list[dict]:
    env = urllib.parse.quote(f"{bb[0]},{bb[1]},{bb[2]},{bb[3]}")
    q = (f"/{PARCEL_LAYER}/query?where=1%3D1&geometry={env}&geometryType=esriGeometryEnvelope"
         f"&inSR=4326&outSR=4326&spatialRel=esriSpatialRelIntersects"
         f"&outFields=PNU,JIBUN,JIMOK,JIGA,SPACE_AREA&returnGeometry=true&f=geojson")
    g = arc(q)
    out = []
    for ft in g.get("features", []):
        geom = ft.get("geometry") or {}
        c = geom.get("coordinates") or []
        ring = c[0] if geom.get("type") == "Polygon" and c else (
            max((p[0] for p in c), key=len) if geom.get("type") == "MultiPolygon" and c else [])
        if len(ring) < 4:
            continue
        p = ft.get("properties", {})
        out.append({
            "pnu": p.get("PNU"),
            # 'JIBUN' 은 '238-4대' 처럼 지목 한 글자가 붙어 온다 (실측)
            "jibun": (p.get("JIBUN") or "").strip().rstrip("대전답임과잡도천구원묘유창장철수사체園").strip(),
            "jimok": p.get("JIMOK"),
            "jiga": p.get("JIGA"),
            "area_m2": p.get("SPACE_AREA"),
            "centroid": ring_centroid(ring),
            "ring": ring,
        })
    return out


# ── 국토부 실거래 ──────────────────────────────────────────────────────
def rtms(kind: str, lawd_cd: str, ym: str) -> list[dict]:
    svc, op = RTMS_SVC[kind]
    url = (f"{RTMS_BASE}/{svc}/{op}?serviceKey={RTMS_KEY_Q}"
           f"&LAWD_CD={lawd_cd}&DEAL_YMD={ym}&numOfRows=1000&pageNo=1")
    body = http(url).decode("utf-8", "replace")
    try:
        root = ET.fromstring(body)
    except ET.ParseError:
        print(f"    ! 파싱 실패 {kind} {ym}: {body[:160]}")
        return []
    code = root.findtext(".//resultCode") or root.findtext(".//returnReasonCode")
    if code not in (None, "00", "000"):
        print(f"    ! API 오류 {kind} {ym}: {code} {root.findtext('.//resultMsg')}")
        return []
    rows = []
    for it in root.iter("item"):
        d = {c.tag: (c.text or "").strip() for c in it}
        rows.append(d)
    return rows


def _num(v: str) -> float | None:
    v = (v or "").replace(",", "").strip()
    try:
        return float(v)
    except ValueError:
        return None


def to_trade(kind: str, d: dict) -> dict | None:
    """
    국토부 응답 → 내부 필드 (2026-08 실측 응답 기준)

    연립다세대(RH): umdNm, jibun('175-30' 완전 공개), mhouseNm, houseType(다세대|연립),
                   excluUseAr(전용㎡), **landAr(대지권면적㎡)**, floor, buildYear
    단독다가구(SH): umdNm, jibun('6**' 마스킹), houseType(단독|다가구),
                   totalFloorAr(연면적), plottageAr(대지면적), buildYear
    토지(Land)   : 활용신청 시에만. dealArea 등
    """
    def pick(*keys):
        for k in keys:
            if d.get(k):
                return d[k]
        return ""

    amount = _num(pick("dealAmount", "거래금액"))
    y, m, day = pick("dealYear", "년"), pick("dealMonth", "월"), pick("dealDay", "일")
    if amount is None or not (y and m and day):
        return None

    jibun = pick("jibun", "지번").strip()
    if not jibun:
        bonbun = pick("bonbun", "본번").lstrip("0") or "0"
        bubun = pick("bubun", "부번").lstrip("0")
        jibun = f"{bonbun}-{bubun}" if bubun else bonbun

    house = pick("houseType") or kind
    # houseType 이 서비스명 그대로 오는 경우가 있다(실측 4건) → ZoneTrade 타입 값으로 정규화
    house = {"연립다세대": "다세대", "단독다가구": "단독", "다가구": "단독"}.get(house, house)
    if house not in ("다세대", "연립", "단독", "토지"):
        house = "다세대"

    return {
        "kind": house,
        "d": f"{y[-2:]}.{int(m):02d}.{int(day):02d}",
        "dong": pick("umdNm", "법정동").strip(),
        "jibun": jibun,
        # 지번 마스킹 여부 — 단독·다가구는 '6**' 처럼 부분 공개된다
        "masked": "*" in jibun,
        "price_100m": round(amount / 10000, 2),        # 만원 → 억
        "exclusive_m2": _num(pick("excluUseAr", "전용면적")),
        # 연립다세대는 대지권면적이 응답에 직접 들어온다 → 건축물대장 없이 대지지분 확보
        "land_share_m2": _num(pick("landAr")) or _num(pick("plottageAr", "dealArea")),
        "approval_year": int(_num(pick("buildYear", "건축년도")) or 0) or None,
        "floor": pick("floor", "층") or None,
        "name": pick("mhouseNm", "연립다세대"),
    }


def match_parcel(t: dict, by_jibun: dict[str, dict], parcels: list[dict]) -> dict | None:
    """
    지번이 완전 공개면(연립·다세대) 구역 내 필지와 정확 매칭한다.
    마스킹('6**')이면(단독·다가구) 구역 안에서 본번 자릿수·앞자리가 맞는 필지를 후보로 본다.
    호출자가 '이 거래가 이 구역에만 걸리는지' 를 따로 확인한다.
    """
    if not t["masked"]:
        return by_jibun.get(t["jibun"])

    prefix = t["jibun"].split("*")[0]
    width = len(t["jibun"].split("-")[0])
    if not prefix:
        return None
    for p in parcels:
        bon = p["jibun"].split("-")[0]
        if bon.startswith(prefix) and len(bon) == width:
            return p
    return None


def zone_dong(z: dict) -> str:
    """구역의 대표 법정동명 — 정비몽땅 대표지번('상도동 84-24')의 첫 토큰"""
    jibun = (z.get("_source") or {}).get("cleanup_jibun") or ""
    m = re.search(r"([가-힣]+동)", jibun)
    return m.group(1) if m else ""


# ══════════════════════════════════════════════════════════════════════
def run(months: int, only_sgg: list[str] | None) -> None:
    if not RTMS_KEY:
        print("RTMS_API_KEY 환경변수가 없습니다.")
        print("공공데이터포털에서 아래 3개 API 활용신청 후 '디코딩된 서비스키'를 넣어주세요:")
        for k, (svc, op) in RTMS_SVC.items():
            print(f"  · {k}: {RTMS_BASE}/{svc}/{op}")
        sys.exit(1)

    zones = json.loads(ZONES_JSON.read_text(encoding="utf-8"))
    if only_sgg:
        zones = [z for z in zones if z["zone_id"].split("-")[1] in only_sgg]
    print(f"대상 구역 {len(zones)}건")

    # 최근 N개월
    today = date.today()
    yms = []
    yy, mm = today.year, today.month
    for _ in range(months):
        yms.append(f"{yy}{mm:02d}")
        mm -= 1
        if mm == 0:
            yy, mm = yy - 1, 12

    # 자치구별 실거래 1회 수집 → 구역별로 분배
    sggs = sorted({z["zone_id"].split("-")[1] for z in zones})
    deals_by_sgg: dict[str, list[dict]] = defaultdict(list)
    disabled: set[str] = set()   # 활용신청이 안 된 서비스는 첫 실패 후 건너뛴다
    for sgg in sggs:
        for ym in yms:
            for kind in RTMS_SVC:
                if kind in disabled:
                    continue
                try:
                    for d in rtms(kind, sgg, ym):
                        t = to_trade(kind, d)
                        if t:
                            deals_by_sgg[sgg].append(t)
                except Exception as e:
                    disabled.add(kind)
                    print(f"    ! {kind} 사용 불가 → 이후 생략 ({type(e).__name__}: {str(e)[:70]})")
                time.sleep(0.15)
        print(f"[{sgg}] 실거래 {len(deals_by_sgg[sgg])}건 ({months}개월)")

    # ── 1차: 구역별 후보 수집 ──────────────────────────────────────────
    # 한 거래가 여러 구역에 중복으로 붙는 것을 막으려면 전 구역을 본 뒤 확정해야 한다.
    cands: dict[str, list[tuple[dict, dict]]] = {}   # zone_id → [(trade, parcel)]
    owners: dict[int, list[str]] = defaultdict(list)  # id(trade) → 후보 zone_id 들
    stat = {"정확": 0, "추정후보": 0, "동불일치": 0}

    for i, z in enumerate(zones, 1):
        ring = z["geom_geojson"]["coordinates"][0]
        sgg = z["zone_id"].split("-")[1]
        dong = zone_dong(z)
        try:
            parcels = parcels_in_bbox(bbox_of(ring))
        except Exception as e:
            print(f"  ! 필지 조회 실패 {z['name']}: {type(e).__name__}")
            continue
        # 구역 폴리곤 안의 필지만
        inside = [p for p in parcels if point_in_ring(p["centroid"][1], p["centroid"][0], ring)]
        by_jibun = {p["jibun"]: p for p in inside}

        rows = []
        for t in deals_by_sgg.get(sgg, []):
            # 법정동이 다르면 같은 지번이라도 다른 땅이다
            if dong and t["dong"] and t["dong"] != dong:
                stat["동불일치"] += 1
                continue
            p = match_parcel(t, by_jibun, inside)
            if not p:
                continue
            rows.append((t, p))
            owners[id(t)].append(z["zone_id"])
            stat["추정후보" if (t["masked"] or t["kind"] == "토지") else "정확"] += 1
        cands[z["zone_id"]] = rows
        if i % 20 == 0:
            print(f"  … {i}/{len(zones)} 구역 후보 수집")
        time.sleep(0.2)

    # ── 2차: 확정 ─────────────────────────────────────────────────────
    # 마스킹 거래는 후보 구역이 정확히 하나일 때만 채택한다 (오배정 방지).
    out: dict[str, list[dict]] = {}
    dropped = 0
    for zone_id, rows in cands.items():
        hits = []
        for t, p in rows:
            if (t["masked"] or t["kind"] == "토지") and len(owners[id(t)]) != 1:
                dropped += 1
                continue
            excl_py = round(t["exclusive_m2"] * PY_PER_M2, 1) if t["exclusive_m2"] else None
            # 연립다세대는 응답의 대지권면적, 단독·토지는 대지면적을 대지지분으로 쓴다
            land_py = round(t["land_share_m2"] * PY_PER_M2, 1) if t["land_share_m2"] else None
            # 공시지가(원/㎡) × 필지면적 → 억. 단독·토지만.
            #
            # 연립·다세대는 비워 둔다. 지분면적을 곱하면 '대지 공시가액'(토지분)이 나오는데,
            # 그건 공동주택 공시가격이 아니다 — 공동주택은 토지+건물 통합가격이고 호별로
            # 매겨진다. 토지분만 공시가격인 척 채우면 사용자가 잘못된 배율을 보게 된다.
            #
            # 채우는 경로는 정해져 있고 활용신청만 남았다:
            #   NSDI 공동주택가격정보 (1611000/nsdi/ApartHousingPriceService)
            #   PNU + 전용면적(±0.1㎡) + 층 으로 호를 특정해 붙인다.
            #   현재 키는 이 서비스에 미승인 상태다 (NO_OPENAPI_SERVICE_ERROR).
            official = (round(p["jiga"] * (p["area_m2"] or 0) / 1e8, 2)
                        if p.get("jiga") and t["kind"] in ("단독", "토지") else None)
            hits.append({
                "d": t["d"], "t": t["kind"],
                "addr": f"{t['dong']} {t['jibun']}" + (f" {t['floor']}층" if t["floor"] else ""),
                "approval_year": t["approval_year"],
                "exclusive_py": excl_py,
                "price_100m": t["price_100m"],
                "official_price_100m": official,
                "land_share_py": land_py,
                "land_ppy_10k": round(t["price_100m"] * 10000 / land_py) if land_py else None,
                "parcel_centroid": p["centroid"],
                # 마스킹 지번을 필지에 근사시킨 건 '구역 내 추정'
                # 토지는 지번이 항상 부분공개('2**')라 필지 확정이 불가능하다 → 전건 추정
                "is_zone_estimated": t["masked"] or t["kind"] == "토지",
            })
        hits.sort(key=lambda x: x["d"], reverse=True)
        if hits:
            out[zone_id] = hits

    total = sum(len(v) for v in out.values())
    est = sum(1 for v in out.values() for h in v if h["is_zone_estimated"])
    kinds = Counter(h["t"] for v in out.values() for h in v)
    kinds_est = Counter(h["t"] for v in out.values() for h in v if h["is_zone_estimated"])
    print(f"\n지번 정확매칭 {stat['정확']} · 마스킹 후보 {stat['추정후보']} "
          f"(복수구역 중복 {dropped}건 제외) · 법정동 불일치 제외 {stat['동불일치']}")
    print(f"매칭 실거래 {total}건 (구역 내 추정 {est}건) · 거래 있는 구역 {len(out)}/{len(zones)}")
    print("유형별:", ", ".join(f"{k} {v}건(추정 {kinds_est.get(k, 0)})" for k, v in kinds.most_common()))
    # 일부 자치구만 돌렸으면 나머지는 기존 파일에서 살린다.
    # 그냥 덮어쓰면 --sgg 한 번에 서울 나머지 실거래가 통째로 사라진다.
    if only_sgg:
        touched = tuple(f"seoul-{s}-" for s in only_sgg)
        if OUT.exists():
            kept = {k: v for k, v in json.loads(OUT.read_text(encoding="utf-8")).items()
                    if not k.startswith(touched)}
            print(f"부분 실행 — 기존 구역 {len(kept)}개 유지 + 신규 {len(out)}개")
            out = {**kept, **out}

    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"trades.json → {OUT} ({OUT.stat().st_size/1024:.0f} KB · 구역 {len(out)}개)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--months", type=int, default=12)
    ap.add_argument("--sgg", action="append")
    a = ap.parse_args()
    run(a.months, a.sgg)
