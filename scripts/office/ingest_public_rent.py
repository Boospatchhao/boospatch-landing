# -*- coding: utf-8 -*-
"""공공 통계 임대료 (기획서 13-6) — 현장조사가 없는 건물·동의 임대료를 채운다

  python -m scripts.office.ingest_public_rent

  출처: 한국부동산원 상업용부동산 임대동향조사 (R-ONE 통계 Open API, 분기)
    T241873134863890  층별 임대료 (중대형상가)  — 상권 × 층, 천원/㎡ (월)
    T246233134891629  층별 임대료 (소규모상가)  — 중대형상가에 값이 없는 상권·층을 채운다
  키: 환경변수 R_ONE_API_KEY (www.reb.or.kr/r-one 에서 무료 발급). 키가 없으면 아무것도 바꾸지 않는다
      (키 없이 부르면 5건 견본만 준다. 견본을 페이지로 넘겨 전체를 받는 우회는 하지 않는다)
  상권 위치: 상권 이름을 카카오 로컬 키워드 검색으로 찾는다 (KAKAO_REST_API_KEY)

  만드는 것
    public_rent(region, full, band, rent_ppy, quarter, src)   층 구분 B / 1 / 2 / 3+, 평당 월세(원)
    public_rent_region(region, full, lat, lng)
    area_stat.rent1f_public_ppy                              동 중심에서 1.5km 안 가장 가까운 상권의 1층
    area_stat.vacancy, vacancy_quarter                       같은 방식으로 상권 공실률 (중대형상가). 1.5km 안에 없으면 서울 전체
                                                             (건물 임대 수입은 이 공실률을 빼고 계산한다, 기획서 4-3)
"""
from __future__ import annotations

import json
import math
import re
import sys
import urllib.parse
import urllib.request
from collections import defaultdict

from ._common import M2_PER_PY, env_key, log, office_db

sys.stdout.reconfigure(encoding="utf-8")

R_ONE = "https://www.reb.or.kr/r-one/openapi/SttsApiTblData.do"
TABLES = [("T241873134863890", "mid"), ("T246233134891629", "small")]
VACANCY_TABLE = "T249633134845544"   # 지역별 공실률 (중대형상가) — 상권, 대권역, 서울
DDL = """
CREATE TABLE IF NOT EXISTS public_rent(
  region TEXT NOT NULL, full TEXT NOT NULL, band TEXT NOT NULL, rent_ppy INTEGER NOT NULL, quarter TEXT NOT NULL, src TEXT NOT NULL,
  PRIMARY KEY(full, band));
CREATE TABLE IF NOT EXISTS public_rent_region(full TEXT PRIMARY KEY, region TEXT NOT NULL, lat REAL, lng REAL);
"""
DONG_RADIUS_M = 1500


def band_of(floor: str) -> str | None:
    """'지하1층' → B, '1층' → 1, '2층' → 2, '3층', '3층이상', '4~5층' 등 → 3+"""
    f = floor.replace(" ", "")
    if f.startswith("지하"):
        return "B"
    m = re.match(r"(\d+)", f)
    if not m:
        return None
    n = int(m.group(1))
    return "1" if n == 1 else "2" if n == 2 else "3+"


def r_one(key: str, table: str) -> list[dict]:
    rows: list[dict] = []
    page = 1
    while True:
        q = urllib.parse.urlencode({"KEY": key, "Type": "json", "STATBL_ID": table, "DTACYCLE_CD": "QY", "pIndex": page, "pSize": 1000})
        doc = json.loads(urllib.request.urlopen(urllib.request.Request(f"{R_ONE}?{q}", headers={"User-Agent": "boospatch-office"}), timeout=60).read())
        body = doc.get("SttsApiTblData")
        if not body:
            raise RuntimeError(f"{table}: {str(doc)[:120]}")
        total = body[0]["head"][0]["list_total_count"]
        part = body[1]["row"] if len(body) > 1 else []
        rows += part
        if not part or len(rows) >= total:
            return rows
        page += 1


# 상권 위치: 이름만 검색하면 엉뚱한 곳이 잡히는 상권(도로 이름, 'A/B' 묶음)은 기준 역을 정해 그 역들의 가운데로 본다
ANCHORS: dict[str, list[str]] = {
    "강남대로": ["강남역", "신논현역"], "테헤란로": ["역삼역", "선릉역"], "도산대로": ["신사역", "압구정로데오역"],
    "학동/강남구청역": ["학동역", "강남구청역"], "방배역/내방역": ["방배역", "내방역"], "양재말죽거리": ["양재역"],
    "종로": ["종각역", "종로3가역"], "동대문": ["동대문역", "동대문역사문화공원역"], "남대문": ["회현역"],
    "을지로": ["을지로입구역", "을지로3가역"], "명동": ["명동역"], "시청": ["시청역"], "광화문": ["광화문역"],
    "충무로": ["충무로역"], "방산시장": ["을지로4가역"], "홍대/합정": ["홍대입구역", "합정역"], "신촌/이대": ["신촌역", "이대역"],
    "잠실/송파": ["잠실역", "송파역"], "독산/시흥": ["독산역", "금천구청역"], "혜화동": ["혜화역"], "경희대": ["회기역"],
    "숙명여대": ["숙대입구역"], "성신여대": ["성신여대입구역"], "건대입구": ["건대입구역"], "서울대입구역": ["서울대입구역"],
    "목동": ["오목교역"], "뚝섬": ["뚝섬역", "성수역"], "청량리": ["청량리역"], "이태원": ["이태원역"], "용산역": ["용산역"],
    "압구정": ["압구정역", "압구정로데오역"], "청담": ["청담역"], "왕십리": ["왕십리역"], "사당": ["사당역"], "수유": ["수유역"],
}


def _kakao(key: str, query: str, station: bool) -> list[dict]:
    params = {"query": query, "size": 5}
    if station:
        params["category_group_code"] = "SW8"
    req = urllib.request.Request("https://dapi.kakao.com/v2/local/search/keyword.json?" + urllib.parse.urlencode(params),
                                 headers={"Authorization": f"KakaoAK {key}"})
    return [d for d in json.loads(urllib.request.urlopen(req, timeout=20).read()).get("documents", [])
            if (d.get("address_name") or "").startswith("서울")]


def station_at(key: str, name: str) -> tuple[float, float] | None:
    """'신촌역' → 지하철역 좌표 (역 이름이 그 이름으로 시작하는 것)"""
    base = name.removesuffix("역")
    for d in _kakao(key, name if name.endswith("역") else name + "역", True):
        if d["place_name"].replace(" ", "").startswith(base):
            return float(d["y"]), float(d["x"])
    return None


def kakao_place(key: str, name: str) -> tuple[float, float] | None:
    """상권 위치: 기준 역이 정해져 있으면 그 역들의 가운데 → 'A/B' 는 각 이름의 역 가운데 → 이름의 역 → 이름 검색"""
    parts = ANCHORS.get(name) or name.split("/")
    pts = [p for p in (station_at(key, x) for x in parts) if p]
    if not pts and name not in ANCHORS:
        docs = _kakao(key, "서울 " + name, False)
        pts = [(float(docs[0]["y"]), float(docs[0]["x"]))] if docs else []
    if not pts:
        return None
    return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)


def dist_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot((a[0] - b[0]) * 111_000, (a[1] - b[1]) * 111_000 * math.cos(math.radians(a[0])))


def main() -> None:
    con = office_db()
    con.executescript(DDL)
    if "rent1f_public_ppy" not in [r[1] for r in con.execute("PRAGMA table_info(area_stat)")]:
        con.execute("ALTER TABLE area_stat ADD COLUMN rent1f_public_ppy INTEGER")
    key = _optional("R_ONE_API_KEY")
    if not key:
        log("R_ONE_API_KEY 가 없어 공공 통계 임대료를 받지 않았어요 (기존 값은 그대로)")
        con.commit()
        return
    # 상권 × 층 구분: 같은 층 구분 안의 여러 층은 평균. 중대형상가를 먼저, 비면 소규모상가
    got: dict[tuple[str, str], tuple[float, str, str]] = {}
    for table, src in TABLES:
        rows = [r for r in r_one(key, table) if (r.get("GRP_FULLNM") or "").startswith("서울>") and r.get("ITM_NM") == "임대료" and r.get("DTA_VAL")]
        if not rows:
            continue
        last = max(r["WRTTIME_IDTFR_ID"] for r in rows)
        acc: dict[tuple[str, str], list[float]] = defaultdict(list)
        for r in rows:
            if r["WRTTIME_IDTFR_ID"] != last or r["GRP_FULLNM"].count(">") < 2:
                continue
            b = band_of(r["CLS_NM"])
            if b:
                acc[(r["GRP_FULLNM"], b)].append(float(r["DTA_VAL"]))
        for k, v in acc.items():
            if k not in got:
                got[k] = (sum(v) / len(v), last, src)
        log(f"  {table} ({src}): {last} 서울 상권·층 {len(acc)}개")
    if not got:
        log("받은 값이 없어요. 기존 값은 그대로")
        return
    con.execute("DELETE FROM public_rent")
    con.executemany("INSERT INTO public_rent VALUES(?,?,?,?,?,?)",
                    [(full.split(">")[-1], full, b, round(v * 1000 * M2_PER_PY), q, src) for (full, b), (v, q, src) in got.items()])
    # 상권 위치
    kkey = _optional("KAKAO_REST_API_KEY")
    have = set() if "--relocate" in sys.argv else {r[0] for r in con.execute("SELECT full FROM public_rent_region WHERE lat IS NOT NULL")}
    for full in sorted({f for f, _ in got} - have):
        pos = kakao_place(kkey, full.split(">")[-1]) if kkey else None
        con.execute("INSERT OR REPLACE INTO public_rent_region VALUES(?,?,?,?)", (full, full.split(">")[-1], *(pos or (None, None))))
    # 동 말풍선과 이 지역 요약의 1층 임대료 (현장조사가 없을 때 쓴다)
    regions = [(r[0], (r[1], r[2])) for r in con.execute("SELECT full, lat, lng FROM public_rent_region WHERE lat IS NOT NULL")]
    first = {r[0]: r[1] for r in con.execute("SELECT full, rent_ppy FROM public_rent WHERE band='1'")}
    con.execute("UPDATE area_stat SET rent1f_public_ppy=NULL")
    n = 0
    for code, lat, lng in con.execute("SELECT code, lat, lng FROM area_stat WHERE level='dong' AND lat IS NOT NULL").fetchall():
        near = sorted((dist_m((lat, lng), p), f) for f, p in regions if f in first)
        if near and near[0][0] <= DONG_RADIUS_M:
            con.execute("UPDATE area_stat SET rent1f_public_ppy=? WHERE code=?", (first[near[0][1]], code))
            n += 1
    vacancy(con, key, regions)
    con.commit()
    log(f"공공 통계 임대료: 상권 {len(regions)}곳 · 1층 값이 들어간 동 {n}곳")


def vacancy(con, key: str, regions: list) -> None:
    """상권 공실률 (중대형상가, 최신 분기) → 동마다 가까운 상권, 없으면 서울 전체"""
    rows = [r for r in r_one(key, VACANCY_TABLE) if (r.get("CLS_FULLNM") or "").startswith("서울") and r.get("DTA_VAL") is not None]
    if not rows:
        log("공실률을 받지 못했어요. 기존 값은 그대로")
        return
    last = max(r["WRTTIME_IDTFR_ID"] for r in rows)
    val = {r["CLS_FULLNM"]: float(r["DTA_VAL"]) / 100 for r in rows if r["WRTTIME_IDTFR_ID"] == last}
    seoul = val.get("서울")
    q = f"{int(last[4:])}분기"   # 화면 보조 줄: "부동산원 · 2분기 · 강남대로"
    n_area = n_seoul = 0
    for code, lat, lng in con.execute("SELECT code, lat, lng FROM area_stat WHERE level='dong' AND lat IS NOT NULL").fetchall():
        near = sorted((dist_m((lat, lng), p), f) for f, p in regions if f in val)
        if near and near[0][0] <= DONG_RADIUS_M:
            f = near[0][1]
            con.execute("UPDATE area_stat SET vacancy=?, vacancy_quarter=? WHERE code=?", (round(val[f], 4), f"{q} · {f.split('>')[-1]}", code))
            n_area += 1
        elif seoul is not None:
            con.execute("UPDATE area_stat SET vacancy=?, vacancy_quarter=? WHERE code=?", (round(seoul, 4), f"{q} · 서울", code))
            n_seoul += 1
    if seoul is not None:
        con.execute("UPDATE area_stat SET vacancy=?, vacancy_quarter=? WHERE level IN ('seoul','gu')", (round(seoul, 4), f"{q} · 서울"))
    log(f"공실률 {q}: 상권 값 {n_area}개 동, 서울 전체 값 {n_seoul}개 동 (서울 {seoul * 100:.1f}%)" if seoul is not None else f"공실률 {q}: 상권 값 {n_area}개 동")


def _optional(name: str) -> str:
    try:
        return env_key(name)
    except BaseException:   # env_key 는 키가 없으면 종료한다. 여기서는 없어도 된다
        return ""


if __name__ == "__main__":
    main()
