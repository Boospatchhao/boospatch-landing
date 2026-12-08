# -*- coding: utf-8 -*-
"""매칭 정답률 검사 (다음 작업 [3] 검토 4번)

  python -m scripts.office.check_match_accuracy [--n 500] [--seed 7]

실거래 원본은 일반건물·토지의 지번을 항상 가려서 준다. 그래서 "지번이 공개된 거래"가 없어,
정답 필지를 아는 공공 대장 기록을 거래처럼 만들어 지번을 가린 뒤 같은 매칭을 돌린다.
  · 일반건물: 건축물대장 표제부 (이미 받아 둔 동). 신고값 = 대지면적·연면적·사용승인 연도·주용도·용도지역(토지특성)
  · 토지(지목 대): 토지특성 (이미 받아 둔 필지). 신고값 = 면적·용도지역, 거래가 = 공시지가 × 1.2~3.5배(무작위)
  · 가리기: 본번 첫 자리만 남기고 나머지를 '*' (실거래 원본과 같은 방식)
결과: 맞음(정답 필지) / 틀림(다른 필지) / 불확실(후보 여럿) / 못 찾음
  · 대장 값을 그대로 신고값으로 써서 실제 신고보다 깨끗하다. 실제 정답률은 이보다 조금 낮을 수 있다
"""
from __future__ import annotations

import argparse
import json
import random
import sys
from collections import Counter

from ._common import QuotaExceeded, log, num, raw_db
from .match_buildings import find_by_titles, find_parcel, land_char, titles_by_pnu

sys.stdout.reconfigure(encoding="utf-8")
COMMERCIAL = ("근린생활", "업무", "판매", "숙박", "의료", "교육연구", "위락", "문화")


def mask_of(pnu: str) -> str:
    bun = pnu[11:15].lstrip("0")
    if len(bun) == 1:   # 실거래 원본은 한 자리 본번을 '*' 로 통째로 가린다
        return ("산" if pnu[10] == "2" else "") + "*"
    return ("산" if pnu[10] == "2" else "") + bun[0] + "*" * (len(bun) - 1)


def nrg_samples(raw, n: int, rnd: random.Random, star: bool = False) -> list[dict]:
    dongs = sorted({k.split(":")[0] for (k,) in raw.execute("SELECT key FROM raw WHERE api='hub_dong_title'")})
    pool = []
    for d in dongs:
        by = titles_by_pnu(raw, d) or {}
        for pnu, ts in by.items():
            if len(ts) != 1:      # 한 필지에 건물 여럿은 실거래 '일반건물' 한 건과 맞추기 어렵다
                continue
            t = ts[0]
            use = str(t.get("mainPurpsCdNm") or "")
            year = str(t.get("useAprDay") or "").strip()[:4]
            if not any(w in use for w in COMMERCIAL) or not year.isdigit():
                continue
            if not (num(t.get("platArea")) and num(t.get("totArea"))):
                continue
            pool.append({"truth": pnu, "dong": d, "src": "nrg", "jibun_mask": mask_of(pnu), "land_area": num(t.get("platArea")),
                         "bld_area": num(t.get("totArea")), "build_year": int(year), "use_name": use, "land_use": None, "amount": None})
    if star:
        pool = [p for p in pool if p["jibun_mask"].endswith("*") and len(p["jibun_mask"].lstrip("산")) == 1]
    rnd.shuffle(pool)
    out = []
    for p in pool:   # 신고 용도지역 = 정답 필지의 토지특성 용도지역 (실거래 원본에도 용도지역이 있다)
        if len(out) >= n:
            break
        try:
            lc, _ = land_char(raw, p["truth"])
        except QuotaExceeded:   # 오늘 몫을 다 썼으면 이미 받아 둔 필지만 표본으로 쓴다
            continue
        p["land_use"] = (lc.get("prposArea1Nm") or "").replace("지역", "") if lc else None
        out.append(p)
    return out


def land_samples(raw, n: int, rnd: random.Random, star: bool = False) -> list[dict]:
    pool = []
    for key, body in raw.execute("SELECT key, body FROM raw WHERE api='vworld_landchar'"):
        try:
            rows = (json.loads(body).get("landCharacteristicss") or {}).get("field") or []
        except Exception:
            continue
        if not rows:
            continue
        r = max(rows, key=lambda x: (x.get("stdrYear", ""), x.get("stdrMt", "")))
        pnu = r.get("pnu") or key.split(":")[0]
        if r.get("lndcgrCodeNm") != "대" or not num(r.get("lndpclAr")) or not num(r.get("pblntfPclnd")) or len(pnu) != 19:
            continue
        area = num(r.get("lndpclAr"))
        pool.append({"truth": pnu, "dong": pnu[:10], "src": "land", "jibun_mask": mask_of(pnu), "land_area": area, "bld_area": None,
                     "build_year": None, "use_name": "대", "land_use": (r.get("prposArea1Nm") or "").replace("지역", ""),
                     "amount": int(num(r.get("pblntfPclnd")) * area * rnd.uniform(1.2, 3.5))})
    if star:
        pool = [p for p in pool if len(p["jibun_mask"].lstrip("산")) == 1]
    rnd.shuffle(pool)
    seen, out = set(), []
    for p in pool:
        if p["truth"] not in seen:
            seen.add(p["truth"]); out.append(p)
        if len(out) >= n:
            break
    return out


def run(raw, deals: list[dict]) -> Counter:
    res: Counter = Counter()
    for d in deals:
        stats: Counter = Counter()
        got, note = None, ""
        try:
            if d["src"] == "nrg":
                got, note, _ = find_by_titles(raw, d, d["dong"], stats)
            if not got and note != "ambiguous" and not note.startswith("error"):
                p, note = find_parcel(raw, d, d["dong"], stats)
                got = p["pnu"] if p else None
        except QuotaExceeded:
            res["한도로 못 봄"] += 1
            continue
        if note.startswith("error"):
            res["오류"] += 1
        elif got:
            res["맞음" if got == d["truth"] else "틀림"] += 1
        elif note == "ambiguous":
            res["불확실"] += 1
        else:
            res["못 찾음"] += 1
    return res


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=500)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--only", choices=["nrg", "land"])
    ap.add_argument("--star", action="store_true", help="지번이 '*' 하나(본번 한 자리)인 거래만 검사")
    a = ap.parse_args()
    rnd = random.Random(a.seed)
    raw = raw_db()
    nrg = nrg_samples(raw, a.n, rnd, a.star)   # 같은 seed 면 토지 표본도 늘 같게, 일반건물 표본을 먼저 뽑는다
    land = land_samples(raw, a.n, rnd, a.star)
    for name, deals in (("일반건물", nrg if a.only != "land" else []), ("토지", land if a.only != "nrg" else [])):
        if not deals:
            continue
        r = run(raw, deals)
        n = sum(r.values())
        log(f"{name}{' (* 지번만)' if a.star else ''} {n}건: " + ", ".join(f"{k} {v}건 ({v * 100 / n:.1f}%)" for k, v in r.most_common()))


if __name__ == "__main__":
    main()
