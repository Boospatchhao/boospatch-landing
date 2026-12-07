# -*- coding: utf-8 -*-
"""오피스/건물 하루 한 번 갱신 — 실거래 수집 → 필지 매칭 → 집계·추정가 → 주변 상권 통계

  python -m scripts.office.run_daily              # 최근 3개월 다시 받고, 못 한 매칭을 이어서
  python -m scripts.office.run_daily --months 36  # 처음부터 (원본 캐시가 있으면 호출하지 않는다)

이어서 돌려도 안전하다
  · 원본 응답은 data/office/raw.db 에 남아 있어 같은 호출을 다시 하지 않는다
  · 매칭은 아직 안 본 거래(match_note 가 비었거나 error)만 최근 거래부터 본다
  · 공공 API 가 요청제한(쿼터)을 알리면 그 자리에서 멈추고 집계까지는 마친다.
    남은 거래는 다음 실행에서 이어진다 (실제 한도는 포털 마이페이지 기준이다)
"""
from __future__ import annotations

import argparse
import subprocess
import sys

from ._common import ROOT, log

sys.stdout.reconfigure(encoding="utf-8")


def run(*args: str) -> int:
    log("▶", " ".join(args))
    return subprocess.call([sys.executable, "-u", "-m", *args], cwd=ROOT)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--months", type=int, default=3)
    a = ap.parse_args()
    run("scripts.office.ingest_deals", "--all", "--months", str(a.months))
    run("scripts.office.match_buildings", "--all")
    code = run("scripts.office.build_stats")
    # 주변 상권: 생활인구(250m 격자)는 OpenAPI 가 하루 치만 줘서 매일 받아야 쌓인다.
    # 분기 통계는 새 분기가 올라왔을 때만, 지하철은 아직 안 받은 날만 받는다
    run("scripts.office.ingest_area")
    run("scripts.office.build_area")
    run("scripts.office.ingest_public_rent")   # 공공 통계 임대료 (13-6). R_ONE_API_KEY 가 없으면 건너뛴다
    sys.exit(code)


if __name__ == "__main__":
    main()
