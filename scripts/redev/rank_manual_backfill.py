# -*- coding: utf-8 -*-
"""
수기 매핑 우선순위 산출
========================

`stage_dates_report.json` 의 미매칭 구역을 실거래 건수·매물 보유와 조인해
수기 입력(stage_dates_manual.json) 우선순위를 매긴다.

우선 대상 기준 (둘 중 하나면 우선)
  · 실거래 10건 이상
  · 매물 보유

출력: scripts/redev/manual_backfill_priority.json  +  콘솔 상위 목록

사용:
    python scripts/redev/rank_manual_backfill.py
    python scripts/redev/rank_manual_backfill.py --top 40
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "app" / "redev" / "_data"
HERE = Path(__file__).resolve().parent
REPORT = HERE / "stage_dates_report.json"
OUT = HERE / "manual_backfill_priority.json"

MIN_TRADES = 10


def run(top: int) -> None:
    report = json.loads(REPORT.read_text(encoding="utf-8"))
    zones = {z["zone_id"]: z for z in json.loads((DATA / "zones.json").read_text(encoding="utf-8"))}
    trades = json.loads((DATA / "trades.json").read_text(encoding="utf-8"))

    # 매물은 아직 mock — 구역별 보유 여부만 본다
    listings_path = ROOT / "app" / "redev" / "_mock" / "listings.ts"
    listing_zones: set[str] = set()
    if listings_path.exists():
        for line in listings_path.read_text(encoding="utf-8").splitlines():
            if "zone_id: '" in line:
                listing_zones.add(line.split("zone_id: '")[1].split("'")[0])

    rows = []
    for u in report["unmatched"]:
        zid = u["zone_id"]
        z = zones.get(zid)
        if not z:
            continue
        ts = trades.get(zid, [])
        # 토지는 참고 행이라 우선순위 산정에서 제외한다
        solid = [t for t in ts if t["t"] != "토지"]
        n_trade = len(solid)
        n_listing = 1 if zid in listing_zones else 0
        priority = n_trade >= MIN_TRADES or n_listing > 0
        rows.append({
            "zone_id": zid,
            "gu": u["gu"],
            "name": z["name"],
            "cleanup_name": u["name"],
            "biz_type": z["biz_type"],
            "stage": u["stage"],
            "trades": n_trade,
            "trades_land": len(ts) - n_trade,
            "has_listing": bool(n_listing),
            "priority": priority,
        })

    rows.sort(key=lambda r: (not r["priority"], -r["trades"], r["name"]))
    prio = [r for r in rows if r["priority"]]

    OUT.write_text(json.dumps({"criteria": f"실거래 {MIN_TRADES}건 이상 또는 매물 보유",
                               "priority_count": len(prio), "rows": rows},
                              ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"미매칭 {len(rows)}건 중 우선 대상 {len(prio)}건 "
          f"(기준: 실거래 {MIN_TRADES}건 이상 또는 매물 보유)\n")
    print(f"{'구':<7}{'구역명':<26}{'유형':<12}{'단계':<12}{'실거래':>5}{'토지':>5}  매물")
    print("-" * 78)
    for r in prio[:top]:
        print(f"{r['gu']:<7}{r['name'][:24]:<26}{r['biz_type']:<12}{r['stage'][:10]:<12}"
              f"{r['trades']:>5}{r['trades_land']:>5}  {'있음' if r['has_listing'] else '-'}")
    rest = len(prio) - min(top, len(prio))
    if rest > 0:
        print(f"... 외 {rest}건")
    print(f"\n전체 목록 → {OUT}")
    print(f"수기 입력 → {HERE / 'stage_dates_manual.json'}  형식: {{\"zone_id\": \"CODE\"}}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--top", type=int, default=25)
    a = ap.parse_args()
    run(a.top)
