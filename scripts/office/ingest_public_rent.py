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


def kakao_place(key: str, name: str) -> tuple[float, float] | None:
    q = "서울 " + name.split("/")[0]
    req = urllib.request.Request("https://dapi.kakao.com/v2/local/search/keyword.json?" + urllib.parse.urlencode({"query": q, "size": 5}),
                                 headers={"Authorization": f"KakaoAK {key}"})
    for d in json.loads(urllib.request.urlopen(req, timeout=20).read()).get("documents", []):
        if (d.get("address_name") or "").startswith("서울"):
            return float(d["y"]), float(d["x"])
    return None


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
    have = {r[0] for r in con.execute("SELECT full FROM public_rent_region WHERE lat IS NOT NULL")}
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
    con.commit()
    log(f"공공 통계 임대료: 상권 {len(regions)}곳 · 1층 값이 들어간 동 {n}곳")


def _optional(name: str) -> str:
    try:
        return env_key(name)
    except BaseException:   # env_key 는 키가 없으면 종료한다. 여기서는 없어도 된다
        return ""


if __name__ == "__main__":
    main()
