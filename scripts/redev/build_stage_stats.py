# -*- coding: utf-8 -*-
"""
단계 전환 소요기간 통계 → app/redev/_data/stage_durations.json
================================================================

소스: 서울 열린데이터광장 `TbSeoulRedevStatus` (ingest_stage_dates.py 와 동일)
      구역마다 단계별 인가 일자가 최대 8개 들어 있다. 인접한 두 일자의 간격이
      곧 그 전환에 걸린 기간이다.

이 통계로 타임라인이 "지금 단계에 몇 개월째인지 / 서울 평균은 몇 개월인지" 를 말한다.

주의 — 이 데이터셋에는 재개발·재건축만 있다.
  신통기획·모아타운·지역주택·역세권·가로주택은 단계 이력이 없어 통계가 안 나온다.
  없는 유형은 '전체' 로 폴백하지 않는다. 트랙이 달라 비교가 성립하지 않는다.

표본이 얇은 전환은 지우지 않고 n 을 그대로 실어 보낸다. 몇 건부터 보여줄지는
화면이 정한다(STAGE_STATS_MIN_N).

사용:
    python scripts/redev/build_stage_stats.py
    python scripts/redev/build_stage_stats.py --dry-run
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import re
import statistics
import sys
from collections import defaultdict
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / "app" / "redev" / "_data" / "stage_durations.json"

# 수집·인증 로직은 ingest_stage_dates 가 이미 갖고 있다. 복제하지 않는다.
_spec = importlib.util.spec_from_file_location("stage_dates", HERE / "ingest_stage_dates.py")
SD = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(SD)

# 단계 라벨 → 소스 컬럼
STAGE_COL = {
    "정비구역지정": "ZONE_DESIGNATION_INIT_YMD",
    "추진위승인": "PROMOTION_COMMITTEE_YMD",
    "조합설립인가": "ASSOCIATION_ESTABLISHMENT_YMD",
    "통합심의": "ARCHITECTURAL_REVIEW_YMD",
    "사업시행인가": "BIZ_IMPLEMENTATION_INIT_YMD",
    "관리처분인가": "MGMT_DISPOSITION_INIT_YMD",
    "이주·철거": "MIGRATION_START_YMD",
    "착공": "CONSTRUCTION_START_YMD",
}

CONSTANTS = ROOT / "app" / "redev" / "_lib" / "constants.ts"


def ui_tracks() -> dict[str, list[str]]:
    """
    화면이 쓰는 STAGE_TRACK 을 그대로 읽는다.
    여기서 자체 트랙을 만들면 키가 어긋나 타임라인이 통계를 못 찾는다
    (실측: 화면의 '조합설립인가→사업시행인가' 가 통계엔 통합심의를 거쳐 둘로 쪼개져 있었다).
    """
    src = CONSTANTS.read_text(encoding="utf-8")
    block = src.split("export const STAGE_TRACK", 1)[1].split("} as const", 1)[0]
    out: dict[str, list[str]] = {}
    for m in re.finditer(r"(\w+)\s*:\s*\[([^\]]*)\]", block):
        out[m.group(1)] = re.findall(r"'([^']+)'", m.group(2))
    return out

# 소스 사업구분 → 우리 BizType
BIZ = {
    "주택정비형재개발": "jaegaebal",
    "도시정비형재개발": "jaegaebal",
    "공동주택재건축": "jaegeonchuk",
    "아파트지구재건축": "jaegeonchuk",
    "단독주택재건축": "jaegeonchuk",
}


def months(ymd: str) -> int | None:
    """'2021-02-26' → 월 단위 정수. 형식이 어긋나면 None."""
    p = (ymd or "").split("-")
    if len(p) < 2 or not p[0].isdigit() or not p[1].isdigit():
        return None
    y, m = int(p[0]), int(p[1])
    return y * 12 + m if 1900 < y < 2200 and 1 <= m <= 12 else None


def run(dry: bool) -> None:
    tracks = ui_tracks()
    missing = sorted(set(BIZ.values()) - set(tracks))
    if missing:
        raise SystemExit(f"constants.ts STAGE_TRACK 에 {missing} 가 없다 — 파싱이 깨졌다")

    rows = SD.fetch_all(SD.env_key("SEOUL_OPENAPI_KEY"))
    print(f"{SD.SERVICE}: {len(rows)}건 수집")
    for b in sorted(set(BIZ.values())):
        print(f"  트랙[{b}] {' → '.join(tracks[b])}")

    gaps: dict[str, dict[str, list[int]]] = defaultdict(lambda: defaultdict(list))
    skipped_biz: set[str] = set()
    negative = 0

    for r in rows:
        biz = BIZ.get(r.get("BIZ_TYPE") or "")
        if not biz:
            skipped_biz.add(r.get("BIZ_TYPE") or "(없음)")
            continue
        # 화면 트랙에서 인접한 쌍만 센다.
        # 값이 있는 노드끼리 이어 붙이면 중간이 빈 구역에서 2~3단계 건너뛴 간격이
        # 1단계 소요기간으로 둔갑한다 (실측: '정비구역지정→통합심의 112개월').
        track = tracks[biz]
        for a, b in zip(track, track[1:]):
            ca, cb = STAGE_COL.get(a), STAGE_COL.get(b)
            if not ca or not cb:
                continue
            ma, mb = months(r.get(ca) or ""), months(r.get(cb) or "")
            if ma is None or mb is None:
                continue
            d = mb - ma
            if d < 0:
                # 재지정·재인가로 날짜가 역전된 건이 있다. 기간으로 못 쓴다.
                negative += 1
                continue
            gaps[biz][f"{a}→{b}"].append(d)

    out: dict[str, dict] = {}
    for biz, trans in gaps.items():
        out[biz] = {}
        for key, vals in sorted(trans.items()):
            vals.sort()
            out[biz][key] = {
                "n": len(vals),
                "median": round(statistics.median(vals)),
                "mean": round(statistics.fmean(vals)),
                "p25": vals[len(vals) // 4],
                "p75": vals[(len(vals) * 3) // 4],
            }

    doc = {
        "source": SD.SERVICE,
        "sample_zones": len(rows),
        "note": "재개발·재건축만. 신통·모아·지주택·역세권·가로주택은 소스에 단계 이력이 없다.",
        "unit": "개월",
        "transitions": out,
    }

    print(f"제외된 사업구분: {sorted(skipped_biz) or '없음'}")
    if negative:
        print(f"날짜 역전으로 버린 구간: {negative}건")
    for biz, trans in out.items():
        print(f"\n[{biz}]")
        for k, v in trans.items():
            print(f"  {k:<26} n={v['n']:>3}  중앙값 {v['median']:>3}개월  평균 {v['mean']:>3}  "
                  f"(25~75% {v['p25']}~{v['p75']})")

    if dry:
        print("\n(--dry-run: 파일 미기록)")
        return
    OUT.write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nstage_durations.json → {OUT}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    run(ap.parse_args().dry_run)
