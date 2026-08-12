# -*- coding: utf-8 -*-
"""
서울 정비구역 실데이터 수집 → app/redev/_data/zones.json
=========================================================

두 개의 공개 소스를 조인한다. 인증키 불필요.

  A) 정비사업 정보몽땅 (cleanup.seoul.go.kr) — 사업장명·사업구분·진행단계·대표지번·지도코드
     GET /cleanup/bsnssttus/lscrMainIndx.do?scupBsnsSttus.signguCode={구코드}&cpage&pageSize
     목록 테이블이 정적 HTML 서버렌더 → 진행단계까지 목록에서 확보 (실측)

  B) 서울도시공간포털 UPIS ArcGIS (urban.seoul.go.kr 프록시) — 구역 경계 폴리곤·면적
     레이어 UPIS_C_UQ181(현행 의제처리구역, id=64) / UPIS_H_UQ181(이력, id=163)
     정보몽땅 지도버튼이 여는 mapPopup 의 layerCode 가 UQ181, 인자가 WTNNC_SN (실측)

조인 규칙 (실측 기반)
  1순위: WTNNC_SN 완전일치 **이면서** 구역명 유사도 통과
         (WTNNC_SN 은 재사용되는 사례가 있어 단독 조인은 오매칭을 만든다 — 동작구 흑석1 실측)
  2순위: 구역명 정규화 매칭 ('조합/정비사업/구역' 등 접미 제거 후 포함관계 + 토큰 유사도)

한계 (정직하게 기록)
  - 단계별 이력 날짜는 공개 목록에 없다. 현재 단계만 확보되고 이전 노드는 날짜 없이 달성 처리한다.
  - 토지등소유자수·공급세대는 현재 목록 레이아웃에 없다 → null.
  - 폴리곤 미매칭 구역(고시 전·이력 불일치)은 boundary_kind='estimated' 로 남기되,
    좌표가 없으면 zones.json 에 넣지 않고 리포트에만 남긴다.

사용:
    python scripts/redev/ingest_seoul_zones.py                 # 서울 전역
    python scripts/redev/ingest_seoul_zones.py --sgg 11590     # 동작구만
    python scripts/redev/ingest_seoul_zones.py --report-only   # 파일 안 쓰고 통계만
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
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "app" / "redev" / "_data" / "zones.json"
REPORT = Path(__file__).resolve().parent / "ingest_report.json"

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"

CLEANUP = "https://cleanup.seoul.go.kr/cleanup/bsnssttus/lscrMainIndx.do"
PROXY = "https://urban.seoul.go.kr/proxy/proxy.jsp?"
ARC = "http://98.33.2.225:6080/arcgis/rest/services/UPIS/20200526_WFS/MapServer"
# UQ120 이 구역 도형의 본진이다. UQ181(의제처리구역)은 DGM_NM 이 '주택재개발사업구역'
# 처럼 사업유형 일반명인 도형이 많아 이름으로는 원리적으로 못 붙는다.
#   실측(동작구): UQ120 121건(이름 정상) vs UQ181 46건(익명 다수) → 매칭 17→23건
LAYER_ZONE, LAYER_CURRENT, LAYER_HISTORY = 12, 64, 163

# SCLAS_CL — 개별 사업장이 아닌 상위 도형. 붙이면 지구 전체가 한 구역으로 그려진다.
SKIP_SCLAS = {"BZ401", "BZ404"}  # 재정비촉진지구 / 존치관리구역

# 같은 구역이 여러 계열로 중복해 들어 있다 — '노량진1'(정비구역·106,152㎡) 과
# '노량진1구역'(재정비촉진구역·132,187㎡). 정비구역계를 쓴다. 촉진구역은 기반시설까지
# 물고 있어 실제 사업 범위보다 넓게 그려진다.
SCLAS_RANK = [
    "BZ101", "BZ102", "BZ103", "BZ104", "BZ107",   # 정비구역 (재개발·재건축)
    "BZ201", "BZ202", "BZ203", "BZ204", "BZ205",   # 모아타운·가로주택·소규모
    "BZ301", "BZ302",                              # 지역주택조합·역세권활성화
    "BZ402",                                       # 재정비촉진구역 — 마지막
]

# BZ 코드 → 사업유형. 정비몽땅에 없는 사업(모아타운·역세권활성화)은 도형의 코드가
# 유일한 유형 근거다.
SCLAS_BIZ = {
    "BZ101": "jaegaebal", "BZ102": "jaegaebal", "BZ103": "jaegaebal",
    "BZ107": "jaegaebal", "BZ205": "jaegaebal",
    "BZ104": "jaegeonchuk", "BZ204": "jaegeonchuk",
    "BZ201": "moa", "BZ202": "garojutaek",
    "BZ301": "jijutaek", "BZ302": "yeoksegwon",
}

# 도형만 있고 사업 목록에 없는 유형 중 지도에 세울 것.
# 청년주택(BZ303)·공급(BZ306)은 정비사업이 아니라 제외한다.
SHAPE_ONLY_SCLAS = {
    "BZ201": "관리계획고시",  # 관리지역으로 고시된 상태 — 도형이 있다는 게 곧 이 단계다
    "BZ301": "미상",
    "BZ302": "미상",
}

DISTRICTS = {
    "11110": "종로구", "11140": "중구", "11170": "용산구", "11200": "성동구",
    "11215": "광진구", "11230": "동대문구", "11260": "중랑구", "11290": "성북구",
    "11305": "강북구", "11320": "도봉구", "11350": "노원구", "11380": "은평구",
    "11410": "서대문구", "11440": "마포구", "11470": "양천구", "11500": "강서구",
    "11530": "구로구", "11545": "금천구", "11560": "영등포구", "11590": "동작구",
    "11620": "관악구", "11650": "서초구", "11680": "강남구", "11710": "송파구",
    "11740": "강동구",
}

DELAY = 0.8

# ── 사업구분 → BIZ_TYPE 키 (constants.ts 와 1:1) ────────────────────────
BIZ_MAP = [
    ("신속통합", "sintong"), ("신통", "sintong"),
    ("모아", "moa"),
    ("가로주택", "garojutaek"),
    ("지역주택", "jijutaek"),
    ("역세권", "yeoksegwon"),
    ("소규모재건축", "jaegeonchuk"),
    ("재건축", "jaegeonchuk"),
    ("재개발", "jaegaebal"),
    ("주거환경", "jaegaebal"),
    ("재정비촉진", "jaegaebal"),
]

# ── 정보몽땅 진행단계 → STAGE_TRACK 노드명 정규화 ───────────────────────
STAGE_MAP = {
    "정비계획 수립": "정비구역지정",
    "정비구역지정": "정비구역지정",
    "구역지정": "구역지정",
    "추진위구성": "추진위승인",
    "추진위원회승인": "추진위승인",
    "조합설립인가": "조합설립인가",
    "조합설립": "조합설립인가",
    "조합창립총회": "조합창립총회",
    "조합원 모집신고": "조합원모집신고",
    "사업시행인가": "사업시행인가",
    "사업계획승인": "사업계획승인",
    "관리처분인가": "관리처분인가",
    "착공": "착공",
}
# 트랙 밖 상태 (StageTimeline 이 다이아몬드 보조 마커로 렌더)
OFF_TRACK = {
    "지구단위계획수립/건축심의/교통심의": "건축·교통심의",
    "철거": "이주·철거",
    "이전고시": "이전고시",
    "분양": "일반분양",
    "조합해산": "조합해산",
    "조합청산": "조합청산",
    "청산 및 조합해산": "해산·청산",
    "시공사선정": "시공사선정",
}
# 서비스에서 제외할 종료 단계
FINISHED = {"조합해산", "조합청산", "해산·청산", "이전고시"}

STAGE_TRACK = {
    "sintong": ["대상지선정", "기획완료", "정비구역지정", "추진위승인", "조합설립", "사업시행인가", "관리처분", "착공"],
    "jaegaebal": ["정비구역지정", "추진위승인", "조합설립인가", "사업시행인가", "관리처분인가", "착공"],
    "jaegeonchuk": ["정비구역지정", "조합설립인가", "사업시행인가", "관리처분인가", "착공"],
    "moa": ["대상지선정", "관리계획수립", "관리계획고시", "조합설립인가", "사업시행인가", "착공"],
    "jijutaek": ["추진위승인", "조합원모집신고", "조합창립총회", "구역지정", "조합설립인가", "사업계획승인", "착공"],
    "yeoksegwon": ["대상지선정", "위원회심의", "정비구역지정", "사업계획승인", "착공"],
    "garojutaek": ["조합설립인가", "통합심의", "사업시행인가", "착공"],
}


# ══════════════════════════════════════════════════════════════════════
def http(url: str, referer: str, timeout: int = 60) -> bytes:
    req = urllib.request.Request(url, headers={
        "User-Agent": UA, "Accept-Language": "ko-KR,ko;q=0.9", "Referer": referer})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def arc(path: str, timeout: int = 120) -> dict:
    raw = http(PROXY + ARC + path, "https://urban.seoul.go.kr/view/map/mapPopup.html", timeout)
    return json.loads(raw.decode("utf-8", "replace"))


def strip_tags(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", s)).strip()


# ── A. 정보몽땅 ────────────────────────────────────────────────────────
def crawl_cleanup(sgg: str) -> list[dict]:
    url = f"{CLEANUP}?scupBsnsSttus.signguCode={sgg}&cpage=1&pageSize=300"
    html = http(url, "https://cleanup.seoul.go.kr/").decode("utf-8", "replace")
    rows = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S):
        tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
        if len(tds) < 7:
            continue
        m = re.search(r"mapOpenPopup\('([^']+)'\)", tr)
        rows.append({
            "sgg_code": sgg,
            "sgg": strip_tags(tds[1]) or DISTRICTS.get(sgg, sgg),
            "biz_raw": strip_tags(tds[2]),
            "name": strip_tags(tds[3]),
            "jibun": strip_tags(tds[4]),
            "stage_raw": strip_tags(tds[5]),
            "wtnnc_sn": m.group(1) if m else None,
            "paused": "일시중단" in strip_tags(tds[-1]),
        })
    return rows


# ── A-2. 신속통합기획 ──────────────────────────────────────────────────
# 정비몽땅 사업장 목록의 사업구분에는 신통이 없다(재개발/재건축/지역주택/가로주택/
# 소규모재건축 뿐). 신통 구역은 이 별도 페이지에만 있고, 안 긁으면 통째로 빠진다.
SINTONG = "https://cleanup.seoul.go.kr/cleanup/view/publicIntgrPlanSttn"

# 신통 표의 추진단계 어휘 → STAGE_TRACK.sintong / OFF_TRACK_STATUS
SINTONG_STAGE = {
    "추진위구성": "추진위승인",
    "구역지정": "정비구역지정",
    "추진위승인": "추진위승인",
    "정비계획고시": "정비구역지정",
    "사업인가": "사업시행인가",
    "구의회의견청취": "정비구역지정",
    "시행자지정(조합)": "사업시행자지정",
    "시행자지정(신탁)": "사업시행자지정",
    "신탁시행자지정(신탁)": "사업시행자지정",
    "통심완료": "통합심의",
    "심의": "통합심의",
}
SGG_BY_NAME = {v: k for k, v in DISTRICTS.items()}


def crawl_sintong() -> list[dict]:
    """재개발(.do) + 재건축(2.do) 추진현황 → 정비몽땅 row 와 같은 모양으로"""
    rows = []
    for suffix, biz_raw in ((".do", "신속통합기획"), ("2.do", "신속통합기획 재건축")):
        try:
            html = http(SINTONG + suffix, "https://cleanup.seoul.go.kr/").decode("utf-8", "replace")
        except Exception as e:
            print(f"[신통] {suffix} 실패: {type(e).__name__}: {e}", flush=True)
            continue
        for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", html, re.S):
            tds = [strip_tags(td) for td in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S)]
            if len(tds) < 7 or not tds[0].isdigit():
                continue
            # 재개발 표는 [연번,자치구,구역명,...], 재건축 표는 [연번,구분,자치구,구역명,...].
            # 자리를 고정하면 재건축이 통째로 버려진다 — 자치구 칸을 찾아 기준으로 삼는다.
            gi = next((i for i, t in enumerate(tds[:4]) if t in SGG_BY_NAME), None)
            if gi is None or gi + 1 >= len(tds):
                continue
            gu_nm, nm = tds[gi], tds[gi + 1]
            # 단계 칸이 열마다 밀리는 행이 있다 — 아는 어휘가 있는 칸을 집는다
            stage = next((t for t in tds[gi + 3:] if t in SINTONG_STAGE), "")
            rows.append({
                "sgg_code": SGG_BY_NAME[gu_nm],
                "sgg": gu_nm,
                "biz_raw": biz_raw,
                "name": nm,
                "jibun": tds[2] if JIBUN.search(tds[2]) else "",
                # 단계가 비면 '대상지선정' — 신통 목록에 올랐다는 것 자체가 그 단계다
                "stage_raw": SINTONG_STAGE.get(stage, "대상지선정"),
                "wtnnc_sn": None,
                "paused": False,
            })
    return rows


# ── B. UPIS 폴리곤 ─────────────────────────────────────────────────────
def fetch_upis(sgg: str, layer: int, with_geom: bool) -> list[dict]:
    where = urllib.parse.quote(f"SIGNGU_SE='{sgg}'")
    ids = arc(f"/{layer}/query?where={where}&returnIdsOnly=true&f=json").get("objectIds") or []
    out = []
    chunk = 40 if with_geom else 250
    fields = "OBJECTID,WTNNC_SN,DGM_NM,DGM_AR,LCLAS_CL,MLSFC_CL,SCLAS_CL,CREATE_DAT"
    for i in range(0, len(ids), chunk):
        sel = ",".join(str(x) for x in ids[i:i + chunk])
        fmt = "geojson" if with_geom else "json"
        g = arc(f"/{layer}/query?objectIds={sel}&outFields={fields}"
                f"&returnGeometry={'true' if with_geom else 'false'}&outSR=4326&f={fmt}")
        # layer 를 들고 다녀야 한다 — 레이어가 다르면 OBJECTID 가 겹칠 수 있고,
        # zone_id 가 충돌하면 뒤에 온 구역이 seen_ids 에서 조용히 버려진다.
        if with_geom:
            for ft in g.get("features", []):
                out.append({"layer": layer, "props": ft.get("properties", {}),
                            "geom": ft.get("geometry")})
        else:
            for ft in g.get("features", []):
                out.append({"layer": layer, "props": ft.get("attributes", {}), "geom": None})
        time.sleep(0.25)
    return out


# ── 이름 정규화·유사도 ─────────────────────────────────────────────────
NOISE = re.compile(
    r"(주택정비형|도시정비형|재정비촉진|정비사업|주택재개발|주택재건축|가로주택|자율주택|소규모재건축"
    r"|재개발|재건축|정비구역|구역|사업|조합|추진위원회|추진위|일대|지구|\(가\)|\(주\)|㈜|\s|·|,|\.|-)")


def norm(s: str) -> str:
    return NOISE.sub("", s or "")


# 개별 사업장이 아닌 상위 도형 — 붙이면 지구 전체가 한 구역으로 그려진다
DISTRICT_LEVEL = re.compile(r"(재정비촉진지구|존치관리구역|지구단위계획|택지개발|도시개발구역)|지구\s*$")


def is_district_level(dgm_nm: str) -> bool:
    return bool(DISTRICT_LEVEL.search((dgm_nm or "").strip()))


# 사업유형별 면적 상한(㎡) — 넘으면 상위 도형을 잘못 집은 것으로 본다
AREA_CAP = {
    "garojutaek": 30_000,     # 가로주택은 법상 1만㎡ 미만(예외 포함해도 2만대)
    "moa": 150_000,
    "yeoksegwon": 150_000,
    "jijutaek": 250_000,
    "sintong": 700_000,
    "jaegaebal": 700_000,
    "jaegeonchuk": 700_000,   # 둔촌주공 62만㎡ 가 정상 상한 근처
}


TRAIL = re.compile(
    r"(?:\s*(?:재정비촉진구역|재정비촉진지구"
    r"|주택정비형\s*재개발(?:사업|구역)?|도시정비형\s*재개발(?:사업|구역)?"
    r"|도시환경정비사업|주택환경정비사업|주거환경개선사업"
    r"|주택재개발정비사업|주택재건축정비사업|재개발정비사업|재건축정비사업"
    r"|가로주택정비사업|자율주택정비사업|소규모재건축정비사업|소규모주택정비사업"
    r"|지역주택조합|지역주택"
    r"|정비사업조합|주택재개발사업|주택재건축사업|재개발사업|재건축사업"
    r"|조합설립추진위원회|추진위원회|주택정비형|도시정비형"
    r"|정비사업|정비구역|사업|조합))+\s*$")


def short_name(name: str) -> str:
    """라벨 칩·카드용 축약 — 시안은 짧은 구역명을 전제로 한 폭이다"""
    s = TRAIL.sub("", (name or "").strip()).strip(" ·-")
    s = re.sub(r"\s+", " ", s)
    return s or name


# 구역 번호는 정체성이다 — '장위10' 과 '장위15' 는 다른 구역이다
NUMS = re.compile(r"\d+(?:-\d+)?")


def nums_of(s: str) -> list[str]:
    return NUMS.findall(s or "")


def sim(a: str, b: str) -> float:
    na, nb = norm(a), norm(b)
    if not na or not nb:
        return 0.0
    # 양쪽에 번호가 있으면 완전히 같아야 한다. 다르면 다른 구역이다.
    #   실측 오매칭: '장위10구역' ↔ '장위15구역', '장위11-3구역' ↔ '장위11-2구역'
    ea, eb = nums_of(na), nums_of(nb)
    if ea and eb and set(ea) != set(eb):
        return 0.0
    if na == nb:
        return 1.0
    if na in nb or nb in na:
        # '노량진'(지구) ⊂ '노량진역은하맨션'(가로주택) 처럼 길이 차가 크면
        # 포함관계만으로 같은 구역이라 볼 수 없다 (실측 오매칭 23건의 원인)
        ratio = min(len(na), len(nb)) / max(len(na), len(nb))
        return 0.92 if ratio >= 0.6 else 0.5 * ratio
    return SequenceMatcher(None, na, nb).ratio()


# ── 지번 매칭 ──────────────────────────────────────────────────────────
# 지역주택조합은 조합명과 도형명이 아예 다르다. '대방동 지역주택조합' ↔ '대방동 403-14 일원'.
# 이름 유사도로는 영원히 못 붙지만 지번은 같으므로, 이름이 떨어지면 지번으로 붙인다.
JIBUN = re.compile(r"([가-힣]{2,10}동)\s*(\d+)(?:-(\d+))?")


def jibun_key(s: str) -> tuple[str, str, str] | None:
    m = JIBUN.search(s or "")
    return (m.group(1), m.group(2), m.group(3) or "") if m else None


def jibun_same(a: str, b: str) -> bool:
    """동 + 본번이 같으면 같은 자리로 본다. 부번은 한쪽이 없으면 눈감아 준다."""
    ka, kb = jibun_key(a), jibun_key(b)
    if not ka or not kb or ka[0] != kb[0] or ka[1] != kb[1]:
        return False
    return not ka[2] or not kb[2] or ka[2] == kb[2]


# ── 지오코딩 (브이월드) ────────────────────────────────────────────────
def load_env_key(name: str) -> str:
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
                    return val.strip().strip('"').strip("'")
    return ""


_geo_cache: dict[str, tuple[float, float] | None] = {}


def geocode(gu: str, jibun: str, key: str) -> tuple[float, float] | None:
    """지번 → (lon, lat). 키가 없거나 실패하면 None — 공간매칭만 건너뛴다."""
    if not key or not jibun:
        return None
    addr = f"서울특별시 {gu} {jibun}"
    if addr in _geo_cache:
        return _geo_cache[addr]
    q = urllib.parse.urlencode({
        "service": "address", "request": "getcoord", "version": "2.0",
        "crs": "epsg:4326", "address": addr, "format": "json",
        "type": "parcel", "key": key})
    pt = None
    try:
        raw = http("https://api.vworld.kr/req/address?" + q, "https://map.vworld.kr/", timeout=20)
        d = json.loads(raw.decode("utf-8", "replace"))
        if d.get("response", {}).get("status") == "OK":
            p = d["response"]["result"]["point"]
            pt = (float(p["x"]), float(p["y"]))
    except Exception:
        pt = None
    _geo_cache[addr] = pt
    time.sleep(0.12)
    return pt


def point_in_ring(pt: tuple[float, float], ring: list[list[float]]) -> bool:
    x, y = pt
    inside = False
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i]
        x2, y2 = ring[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


# ── 폴리곤 유틸 ────────────────────────────────────────────────────────
def ring_of(geom: dict | None) -> list[list[float]]:
    """MultiPolygon/Polygon → 가장 큰 외곽 링 하나"""
    if not geom:
        return []
    t, c = geom.get("type"), geom.get("coordinates") or []
    rings = []
    if t == "Polygon":
        rings = [c[0]] if c else []
    elif t == "MultiPolygon":
        rings = [poly[0] for poly in c if poly]
    if not rings:
        return []
    return max(rings, key=len)


def simplify(ring: list[list[float]], max_pts: int = 120) -> list[list[float]]:
    """서버 단순화 전제 — 클라에서 다시 줄이지 않도록 여기서 끝낸다"""
    if len(ring) <= max_pts:
        return [[round(x, 6), round(y, 6)] for x, y in ring]
    step = len(ring) / max_pts
    out = [ring[int(i * step)] for i in range(max_pts)]
    if out[0] != out[-1]:
        out.append(out[0])
    return [[round(x, 6), round(y, 6)] for x, y in out]


def centroid_of(ring: list[list[float]]) -> list[float]:
    """면적 가중 중심 (lat, lng)"""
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


# ── 매핑 ───────────────────────────────────────────────────────────────
def biz_type_of(biz_raw: str, name: str = "") -> str | None:
    """
    사업구분이 1순위지만, 정비몽땅 사업구분에는 신통기획·모아타운·역세권 카테고리가 없다.
    이 셋은 구역명 괄호/접미에 드러나므로(실측) 이름에서 먼저 판정한다.
    """
    for key, val in (("신속통합", "sintong"), ("신통기획", "sintong"),
                     ("모아타운", "moa"), ("모아주택", "moa"),
                     ("역세권 활성화", "yeoksegwon"), ("역세권활성화", "yeoksegwon"),
                     ("역세권 장기전세", "yeoksegwon"), ("역세권장기전세", "yeoksegwon")):
        if key in name:
            return val
    for key, val in BIZ_MAP:
        if key in biz_raw:
            return val
    return None


def stage_of(raw: str, biz: str) -> tuple[str, bool]:
    """(표시 라벨, 트랙 위 여부)"""
    label = STAGE_MAP.get(raw) or OFF_TRACK.get(raw) or raw
    return label, label in STAGE_TRACK[biz]


def build_progress(label: str, on_track: bool, biz: str) -> dict:
    """
    단계 이력 날짜는 공개 소스에 없다. 트랙 위 단계면 이전 노드를 날짜 없이 달성 처리한다.
    (StageTimeline 은 date 가 비어도 done/current 를 정상 렌더한다)
    """
    track = STAGE_TRACK[biz]
    if on_track:
        idx = track.index(label)
        completed = [{"stage": s, "date": None} for s in track[:idx + 1]]
    else:
        completed = []
    return {"completed": completed, "current_status": {"label": label, "date": None}}


# ══════════════════════════════════════════════════════════════════════
def run(sgg_list: list[str], report_only: bool) -> None:
    zones, report = [], {"districts": {}, "unmatched": [], "skipped": Counter()}
    seen_ids: set[str] = set()
    vkey = load_env_key("VWORLD_API_KEY")
    if not vkey:
        print("VWORLD_API_KEY 없음 — 지번 공간매칭을 건너뛴다 (지역주택조합이 대량 누락된다)")
    method_n: Counter = Counter()

    sintong_rows = crawl_sintong()
    print(f"신속통합기획 {len(sintong_rows)}건")

    for sgg in sgg_list:
        gu = DISTRICTS[sgg]
        try:
            biz_rows = crawl_cleanup(sgg)
        except Exception as e:
            print(f"[{gu}] 정보몽땅 실패: {type(e).__name__}: {e}", flush=True)
            continue
        # 신통은 정비몽땅에 없다. 같은 구역이 양쪽에 있으면 신통이 이겨야 유형이 맞는다.
        sin = [r for r in sintong_rows if r["sgg_code"] == sgg]
        biz_rows = sin + biz_rows

        polys = []
        for layer in (LAYER_ZONE, LAYER_CURRENT):
            try:
                polys += fetch_upis(sgg, layer, with_geom=True)
            except Exception as e:
                print(f"[{gu}] UPIS layer {layer} 실패: {type(e).__name__}: {e}", flush=True)

        # 상위 지구 도형 제외 — 개별 사업장에 붙으면 안 된다
        def _district(p: dict) -> bool:
            return (p["props"].get("SCLAS_CL") in SKIP_SCLAS
                    or is_district_level(p["props"].get("DGM_NM", "")))

        district_n = sum(1 for p in polys if _district(p))
        polys = [p for p in polys if not _district(p)]
        # 같은 구역이 정비구역/촉진구역으로 중복 — 정비구역계를 먼저 보게 해 동점에서 이기게 한다
        def _rank(p: dict) -> int:
            c = p["props"].get("SCLAS_CL")
            return SCLAS_RANK.index(c) if c in SCLAS_RANK else len(SCLAS_RANK)

        polys.sort(key=_rank)

        by_code: dict[str, list[dict]] = {}
        for p in polys:
            by_code.setdefault(p["props"].get("WTNNC_SN") or "", []).append(p)

        matched = 0
        for row in biz_rows:
            biz = biz_type_of(row["biz_raw"], row["name"])
            if not biz:
                report["skipped"]["사업구분 미매핑: " + row["biz_raw"]] += 1
                continue

            label, on_track = stage_of(row["stage_raw"], biz)
            if not row["stage_raw"] or label in FINISHED or row["paused"]:
                report["skipped"]["종료·중단: " + (label or "단계없음")] += 1
                continue

            # 1순위 — 이름 매칭. polys 가 SCLAS_RANK 로 정렬돼 있어 동점이면
            #          정비구역계가 이긴다. 코드 매칭을 먼저 돌리면 UQ181 의
            #          촉진구역 도형이 선점해 구역마다 경계 계열이 뒤섞인다.
            best, score, method = None, 0.0, "name"
            for p in polys:
                s = sim(row["name"], p["props"].get("DGM_NM", ""))
                if s > score:
                    best, score = p, s
            if score < 0.72:
                best, score = None, 0.0

            # 2순위 — 고시번호(WTNNC_SN) 일치. 이름이 달라도 같은 고시면 같은 구역이다.
            if best is None:
                for p in by_code.get(row["wtnnc_sn"] or "", []):
                    s = sim(row["name"], p["props"].get("DGM_NM", ""))
                    if s > score:
                        best, score = p, s
                if best is not None and score < 0.55:
                    best, score = None, 0.0
                elif best is not None:
                    method = "code"

            # 3순위 — 지번. UQ120 도형 이름은 '사당동 155-4' 처럼 지번 그 자체인 경우가 많다.
            if best is None:
                cands = [p for p in polys
                         if jibun_same(row["jibun"], p["props"].get("DGM_NM", ""))]
                if len(cands) == 1:  # 둘 이상이면 어느 쪽인지 모른다 — 공간매칭에 넘긴다
                    best, score, method = cands[0], 0.0, "jibun"

            # 4순위 — 지번 좌표가 도형 안에 떨어지는가. 조합명과 도형명이 아예 다른
            #          지역주택조합·가로주택은 이 경로로만 붙는다.
            if best is None and vkey:
                pt = geocode(gu, row["jibun"], vkey)
                if pt:
                    hits = [p for p in polys if point_in_ring(pt, ring_of(p["geom"]))]
                    if hits:
                        # 겹치면 가장 작은 도형 — 상위 구역이 아니라 개별 사업장이다
                        best = min(hits, key=lambda p: p["props"].get("DGM_AR") or 9e9)
                        score, method = 0.0, "spatial"

            # 면적 상한 — 유형에 비해 과도하게 큰 도형은 상위 구역을 잘못 집은 것
            if best is not None:
                area = best["props"].get("DGM_AR") or 0
                cap = AREA_CAP.get(biz, 700_000)
                if area > cap:
                    report["skipped"][f"면적 초과({biz}): {round(area):,}㎡ > {cap:,}㎡"] += 1
                    best = None

            if best is None:
                report["unmatched"].append({"gu": gu, "name": row["name"],
                                            "stage": label, "jibun": row["jibun"]})
                continue

            ring = simplify(ring_of(best["geom"]))
            if len(ring) < 4:
                report["unmatched"].append({"gu": gu, "name": row["name"],
                                            "stage": label, "reason": "geometry 없음"})
                continue

            props = best["props"]
            zone_id = f"seoul-{sgg}-{best['layer']}-{props.get('OBJECTID')}"
            if zone_id in seen_ids:
                continue
            seen_ids.add(zone_id)
            matched += 1
            method_n[method] += 1

            zones.append({
                "zone_id": zone_id,
                "name": short_name(row["name"]),
                "biz_type": biz,
                # UPIS 현행 레이어에 도형이 있다 = 고시된 구역계
                "boundary_kind": "official",
                "geom_geojson": {"type": "Polygon", "coordinates": [ring]},
                "centroid": centroid_of(ring),
                "progress": build_progress(label, on_track, biz),
                "summary": {
                    "area_m2": round(props.get("DGM_AR") or 0) or None,
                    "owners": None, "supply": None,
                    "general_sale": None, "rights_base_date": None,
                },
                "list_meta": {
                    "last_trade_price_100m": None, "last_trade_date": None,
                    "land_ppy_10k": None, "listing_count": 0,
                },
                "_source": {
                    "cleanup_name": row["name"],
                    "cleanup_jibun": row["jibun"],
                    "cleanup_biz": row["biz_raw"],
                    "cleanup_stage": row["stage_raw"],
                    "upis_name": props.get("DGM_NM"),
                    "upis_wtnnc_sn": props.get("WTNNC_SN"),
                    "match_score": round(score, 3),
                    "match_method": method,
                },
            })

        # ── 도형만 있는 사업 ────────────────────────────────────────────
        # 모아타운·역세권활성화는 정비몽땅 사업구분에 아예 없어서, 위 루프로는
        # 도형이 있어도 영영 안 올라간다. 남은 도형을 코드로 판정해 직접 세운다.
        shape_only = 0
        for p in polys:
            code = p["props"].get("SCLAS_CL")
            if code not in SHAPE_ONLY_SCLAS:
                continue
            zone_id = f"seoul-{sgg}-{p['layer']}-{p['props'].get('OBJECTID')}"
            if zone_id in seen_ids:
                continue
            biz = SCLAS_BIZ.get(code)
            ring = simplify(ring_of(p["geom"]))
            if not biz or len(ring) < 4:
                continue
            seen_ids.add(zone_id)
            shape_only += 1
            matched += 1
            method_n["shape"] += 1
            label = SHAPE_ONLY_SCLAS[code]
            zones.append({
                "zone_id": zone_id,
                "name": short_name(p["props"].get("DGM_NM") or ""),
                "biz_type": biz,
                "boundary_kind": "official",
                "geom_geojson": {"type": "Polygon", "coordinates": [ring]},
                "centroid": centroid_of(ring),
                "progress": build_progress(label, label in STAGE_TRACK[biz], biz),
                "summary": {
                    "area_m2": round(p["props"].get("DGM_AR") or 0) or None,
                    "owners": None, "supply": None,
                    "general_sale": None, "rights_base_date": None,
                },
                "list_meta": {
                    "last_trade_price_100m": None, "last_trade_date": None,
                    "land_ppy_10k": None, "listing_count": 0,
                },
                "_source": {
                    "cleanup_name": None, "cleanup_jibun": None,
                    "cleanup_biz": None, "cleanup_stage": None,
                    "upis_name": p["props"].get("DGM_NM"),
                    "upis_wtnnc_sn": p["props"].get("WTNNC_SN"),
                    "upis_sclas": code,
                    "match_score": None,
                    "match_method": "shape",
                },
            })

        report["districts"][gu] = {"사업목록": len(biz_rows), "UPIS폴리곤": len(polys),
                                   "지구제외": district_n, "도형기반": shape_only,
                                   "구역생성": matched}
        print(f"[{gu}] 사업목록 {len(biz_rows):>3} · UPIS {len(polys):>3}"
              f"(지구 {district_n} 제외) → 구역 {matched:>3} (도형기반 {shape_only})", flush=True)
        time.sleep(DELAY)

    print("\n" + "=" * 62)
    print(f"총 구역: {len(zones)}건")
    print("사업유형:", Counter(z["biz_type"] for z in zones).most_common())
    print("현재단계:", Counter(z["progress"]["current_status"]["label"] for z in zones).most_common(10))
    print("매칭경로:", method_n.most_common())
    print(f"미매칭(폴리곤 없음): {len(report['unmatched'])}건")
    print("제외:", report["skipped"].most_common(8))

    report["match_method"] = dict(method_n)
    report["skipped"] = dict(report["skipped"])
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"리포트 → {REPORT}")

    if report_only:
        print("(--report-only: zones.json 미기록)")
        return

    # 일부 자치구만 돌렸으면 나머지는 기존 파일에서 살린다.
    # 그냥 덮어쓰면 --sgg 한 번에 서울 나머지가 통째로 사라진다.
    if len(sgg_list) < len(DISTRICTS) and OUT.exists():
        touched = {f"seoul-{s}-" for s in sgg_list}
        kept = [z for z in json.loads(OUT.read_text(encoding="utf-8"))
                if not any(z["zone_id"].startswith(t) for t in touched)]
        print(f"부분 실행 — 기존 {len(kept)}건 유지 + 신규 {len(zones)}건")
        zones = kept + zones

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(zones, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"zones.json → {OUT} ({OUT.stat().st_size/1024:.0f} KB · 총 {len(zones)}건)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--sgg", action="append", help="자치구 코드 (미지정 시 서울 전역)")
    ap.add_argument("--report-only", action="store_true")
    a = ap.parse_args()
    run(a.sgg or list(DISTRICTS), a.report_only)
