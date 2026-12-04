# -*- coding: utf-8 -*-
"""오피스/건물 하루 한 번 갱신 — 실거래 수집 → 필지 매칭 → 집계·추정가

  python -m scripts.office.run_daily              # 최근 3개월 다시 받고, 못 한 매칭을 이어서
  python -m scripts.office.run_daily --months 36  # 처음부터 (원본 캐시가 있으면 호출하지 않는다)

이어서 돌려도 안전하다
  · 원본 응답은 data/office/raw.db 에 남아 있어 같은 호출을 다시 하지 않는다
  · 매칭은 아직 안 본 거래(match_note 가 비었거나 error)만 최근 거래부터 본다
  · 건축물대장 일일 한도(약 10,000건)를 넘으면 그 자리에서 멈추고 집계까지는 마친다.
    남은 거래는 다음 날 같은 명령으로 이어진다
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
    sys.exit(code)


if __name__ == "__main__":
    main()
