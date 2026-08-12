# -*- coding: utf-8 -*-
"""
단계별 인가 일자 · 공급세대 보강 → zones.json 갱신
====================================================

소스: 서울 열린데이터광장 `TbSeoulRedevStatus` (서울특별시 도시정비사업 통계, 472건)
      http://openapi.seoul.go.kr:8088/{KEY}/json/TbSeoulRedevStatus/{start}/{end}/
      키: SEOUL_OPENAPI_KEY (.env.local)

제공 컬럼 (실측)
  DISTRICT 자치구 · ZONE_NM 구역명 · JIBUN_ADDR 지번 · BIZ_TYPE · BIZ_STAGE
  ZONE_DESIGNATION_INIT_YMD / PROMOTION_COMMITTEE_YMD / ASSOCIATION_ESTABLISHMENT_YMD
  ARCHITECTURAL_REVIEW_YMD / BIZ_IMPLEMENTATION_INIT_YMD / MGMT_DISPOSITION_INIT_YMD
  MIGRATION_START_YMD / CONSTRUCTION_START_YMD
  EXISTING_HOUSEHOLDS(기존세대) / TOT_BUILT_HOUSEHOLDS(총건립세대) / SALE·RENT_BUILT_HOUSEHOLDS

주의 — 토지등소유자수는 이 데이터셋에 없다.
  EXISTING_HOUSEHOLDS 는 '기존 세대수' 이지 '토지등소유자수' 가 아니다.
  근사로 채우지 않고 summary.owners 는 null 을 유지한다.

매칭: 자치구 + 구역명 정규화(공백·괄호·'구역/지구/사업/조합' 접미 제거).
      실패 건은 리포트에 남기고, stage_dates_manual.json 으로 수동 보완할 수 있다.
      { "<zone_id>": "<CODE>" } 형태이며 자동 매칭보다 우선한다.

사용:
    python scripts/redev/ingest_stage_dates.py
    python scripts/redev/ingest_stage_dates.py --dry-run
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.request
from difflib import SequenceMatcher
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parents[2]
ZONES = ROOT / "app" / "redev" / "_data" / "zones.json"
MANUAL = Path(__file__).resolve().parent / "stage_dates_manual.json"
ALIAS = Path(__file__).resolve().parent / "zone_name_alias.json"
REPORT = Path(__file__).resolve().parent / "stage_dates_report.json"

SERVICE = "TbSeoulRedevStatus"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36"}

DISTRICTS = {
    "11110": "종로구", "11140": "중구", "11170": "용산구", "11200": "성동구",
    "11215": "광진구", "11230": "동대문구", "11260": "중랑구", "11290": "성북구",
    "11305": "강북구", "11320": "도봉구", "11350": "노원구", "11380": "은평구",
    "11410": "서대문구", "11440": "마포구", "11470": "양천구", "11500": "강서구",
    "11530": "구로구", "11545": "금천구", "11560": "영등포구", "11590": "동작구",
    "11620": "관악구", "11650": "서초구", "11680": "강남구", "11710": "송파구",
    "11740": "강동구",
}

# STAGE_TRACK 노드 ← 소스 컬럼
STAGE_COL = {
    "정비구역지정": "ZONE_DESIGNATION_INIT_YMD",
    "구역지정": "ZONE_DESIGNATION_INIT_YMD",
    "대상지선정": "ZONE_DESIGNATION_INIT_YMD",
    "관리계획고시": "ZONE_DESIGNATION_INIT_YMD",
    "추진위승인": "PROMOTION_COMMITTEE_YMD",
    "조합설립인가": "ASSOCIATION_ESTABLISHMENT_YMD",
    "조합설립": "ASSOCIATION_ESTABLISHMENT_YMD",
    "통합심의": "ARCHITECTURAL_REVIEW_YMD",
    "사업시행인가": "BIZ_IMPLEMENTATION_INIT_YMD",
    "사업계획승인": "BIZ_IMPLEMENTATION_INIT_YMD",
    "관리처분인가": "MGMT_DISPOSITION_INIT_YMD",
    "관리처분": "MGMT_DISPOSITION_INIT_YMD",
    "착공": "CONSTRUCTION_START_YMD",
}

NOISE = re.compile(
    r"(주택정비형|도시정비형|재정비촉진|정비사업|주택재개발|주택재건축|가로주택|자율주택|소규모재건축"
    r"|재개발|재건축|정비구역|구역|지구|사업|조합|추진위원회|추진위|일대|일원|\(가\)|\(주\)|㈜|\s|·|,|\.|-)")


def env_key(name: str) -> str:
    f = ROOT / ".env.local"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                if k.strip() == name:
                    return v.strip()
    return ""


def norm(s: str) -> str:
    return NOISE.sub("", s or "")


def sim(a: str, b: str) -> float:
    na, nb = norm(a), norm(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    if na in nb or nb in na:
        return 0.93
    return SequenceMatcher(None, na, nb).ratio()


def norm_jibun(v: str) -> str:
    """'상계동154-3' / '상계동 154-3 일대' → '상계동154-3' (동+본번-부번만 남긴다)"""
    m = re.search(r"([가-힣]+동)\s*(\d+)(?:-(\d+))?", v or "")
    if not m:
        return ""
    return f"{m.group(1)}{m.group(2)}" + (f"-{m.group(3)}" if m.group(3) else "")


def ymd(v: str | None) -> str | None:
    """'2026-01-22' → '26.01.22'. 빈 값·형식 불일치는 None"""
    if not v:
        return None
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", v.strip())
    return f"{m.group(1)[2:]}.{m.group(2)}.{m.group(3)}" if m else None


def fetch_all(key: str) -> list[dict]:
    rows: list[dict] = []
    start = 1
    while True:
        url = f"http://openapi.seoul.go.kr:8088/{key}/json/{SERVICE}/{start}/{start + 999}/"
        raw = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
        data = json.loads(raw.decode("utf-8", "replace"))
        if "RESULT" in data and len(data) == 1:
            raise RuntimeError(data["RESULT"]["MESSAGE"])
        body = data[[k for k in data if k != "RESULT"][0]]
        got = body.get("row", [])
        rows += got
        total = int(body.get("list_total_count") or 0)
        if not got or len(rows) >= total:
            return rows
        start += 1000


def run(dry: bool) -> None:
    key = env_key("SEOUL_OPENAPI_KEY")
    if not key:
        print("SEOUL_OPENAPI_KEY 가 .env.local 에 없습니다.")
        sys.exit(1)

    src = fetch_all(key)
    print(f"{SERVICE}: {len(src)}건 수집")

    by_gu: dict[str, list[dict]] = {}
    for r in src:
        by_gu.setdefault((r.get("DISTRICT") or "").strip(), []).append(r)

    zones = json.loads(ZONES.read_text(encoding="utf-8"))
    manual: dict[str, str] = json.loads(MANUAL.read_text(encoding="utf-8")) if MANUAL.exists() else {}
    # 별칭: { "<우리 구역명 또는 zone_id>": "<소스 ZONE_NM>" }
    alias: dict[str, str] = json.loads(ALIAS.read_text(encoding="utf-8")) if ALIAS.exists() else {}
    by_code = {str(r.get("CODE")): r for r in src}

    # 지번 보조키 — 소스 JIBUN_ADDR 기준 (자치구+지번)
    by_jibun: dict[tuple[str, str], dict] = {}
    for r in src:
        j = norm_jibun(r.get("JIBUN_ADDR") or "")
        if j:
            by_jibun.setdefault(((r.get("DISTRICT") or "").strip(), j), r)

    stat = {"매칭": 0, "수동매칭": 0, "별칭매칭": 0, "지번매칭": 0,
            "미매칭": 0, "날짜채움": 0, "공급세대채움": 0}
    unmatched = []

    for z in zones:
        gu = DISTRICTS.get(z["zone_id"].split("-")[1], "")
        name = (z.get("_source") or {}).get("cleanup_name") or z["name"]

        hit = None
        if z["zone_id"] in manual:
            hit = by_code.get(manual[z["zone_id"]])
            if hit:
                stat["수동매칭"] += 1
        # 별칭 테이블 (구역명 표기 차이 — '상계5' ↔ '상계5재정비촉진구역' 등)
        if hit is None:
            want = alias.get(z["zone_id"]) or alias.get(z["name"]) or alias.get(name)
            if want:
                hit = next((r for r in by_gu.get(gu, []) if r.get("ZONE_NM") == want), None)
                if hit:
                    stat["별칭매칭"] += 1
        # 지번 보조키 — 이름이 전혀 달라도 대표지번이 같으면 같은 구역이다
        #   실측: 소스 '상계5동일대'(상계동154-3) ↔ 우리 '상계동 154-3 일대'
        if hit is None:
            j = norm_jibun((z.get("_source") or {}).get("cleanup_jibun") or "")
            if j:
                hit = by_jibun.get((gu, j))
                if hit:
                    stat["지번매칭"] += 1
        if hit is None:
            best, score = None, 0.0
            for r in by_gu.get(gu, []):
                s = sim(name, r.get("ZONE_NM", ""))
                if s > score:
                    best, score = r, s
            if best is not None and score >= 0.82:
                hit, _ = best, score
                stat["매칭"] += 1

        if hit is None:
            stat["미매칭"] += 1
            unmatched.append({"zone_id": z["zone_id"], "gu": gu, "name": name,
                              "stage": z["progress"]["current_status"]["label"]})
            continue

        # ── 단계별 일자 ────────────────────────────────────────────────
        filled = 0
        for node in z["progress"]["completed"]:
            if node.get("date"):
                continue
            col = STAGE_COL.get(node["stage"])
            d = ymd(hit.get(col)) if col else None
            if d:
                node["date"] = d
                filled += 1
        cur = z["progress"]["current_status"]
        if not cur.get("date"):
            col = STAGE_COL.get(cur["label"])
            d = ymd(hit.get(col)) if col else None
            if d:
                cur["date"] = d
                filled += 1
        stat["날짜채움"] += filled

        # ── 공급세대 (총 건립세대). 토지등소유자수는 이 소스에 없다 ──────
        tot = (hit.get("TOT_BUILT_HOUSEHOLDS") or "").strip()
        if tot.isdigit() and int(tot) > 0:
            z["summary"]["supply"] = int(tot)
            stat["공급세대채움"] += 1

        z.setdefault("_source", {})["seoul_stat_code"] = str(hit.get("CODE"))
        z["_source"]["seoul_stat_name"] = hit.get("ZONE_NM")

    print(f"매칭 {stat['매칭']} (수동 {stat['수동매칭']} · 별칭 {stat['별칭매칭']} · 지번 {stat['지번매칭']})"
          f" · 미매칭 {stat['미매칭']}"
          f" · 날짜 {stat['날짜채움']}개 · 공급세대 {stat['공급세대채움']}구역")

    REPORT.write_text(json.dumps({"stat": stat, "unmatched": unmatched},
                                 ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"리포트 → {REPORT} (미매칭 {len(unmatched)}건)")
    if not ALIAS.exists():
        ALIAS.write_text(chr(123)+chr(125)+chr(10), encoding="utf-8")
        print(f'별칭 파일 생성 → {ALIAS}  (형식: {{"우리 구역명": "소스 ZONE_NM"}})')
    if not MANUAL.exists():
        MANUAL.write_text("{}\n", encoding="utf-8")
        print(f"수동 매핑 파일 생성 → {MANUAL}  (형식: {{\"zone_id\": \"CODE\"}})")

    if dry:
        print("(--dry-run: zones.json 미기록)")
        return
    ZONES.write_text(json.dumps(zones, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"zones.json 갱신 → {ZONES}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    run(a.dry_run)
