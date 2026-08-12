# -*- coding: utf-8 -*-
"""
구역 규제 플래그 보강 → zones.json 갱신
========================================

토지거래계약 허가구역
  서울도시공간포털 UPIS `UPIS_C_UQ175`(현행) 도형. 인증키 불필요.
  구역 폴리곤과 허가구역 폴리곤이 겹치는지로 판정한다.
  겹침 판정은 근사다 — 구역 꼭짓점 중 하나라도 허가구역 안에 있거나
  구역 중심이 안에 있으면 적용으로 본다. 경계가 스치는 구역은 과대 판정될 수 있어
  화면에 '구역 일부가 포함될 수 있다' 는 뜻으로 표기한다.

투기과열지구
  국토부가 시군구 단위로 지정하고 공간 도형이 없다. 공개 API 도 없다.
  regulation_manual.json 의 자치구 목록에서 온다. 비어 있으면 아무 구역에도 안 붙는다.
  — 규제는 틀리면 사람이 손해를 본다. 모르면 없다고 하지 말고 아예 말하지 않는다.

사용:
    python scripts/redev/ingest_regulations.py
    python scripts/redev/ingest_regulations.py --dry-run
"""
from __future__ import annotations

import argparse
import datetime
import importlib.util
import json
import sys
import time
import urllib.parse
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ZONES = ROOT / "app" / "redev" / "_data" / "zones.json"
MANUAL = HERE / "regulation_manual.json"

_spec = importlib.util.spec_from_file_location("seoul_zones", HERE / "ingest_seoul_zones.py")
SZ = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(SZ)

LAYER_LAND_PERMIT = 61  # UPIS_C_UQ175
LAND_PERMIT_URL = "https://land.seoul.go.kr/land/"

# 이 레이어에는 성격이 다른 두 도형이 섞여 있다.
#   · 자치구 전역 지정 — 동작구 실측 16,388,601㎡ = 자치구 전체. 서울 전역 아파트 대상.
#   · 구역 단위 지정  — 5만㎡ 안팎. 그 정비구역만 콕 집은 것.
# 가르지 않으면 전역 도형 때문에 서울 모든 구역이 '해당' 이 되어 아무것도 구분하지 못한다.
# 정비구역 하나가 3km² 를 넘는 경우는 없다.
WIDE_AREA_M2 = 3_000_000


def yymmdd(epoch_ms: int | None) -> str | None:
    if not epoch_ms:
        return None
    d = datetime.datetime.utcfromtimestamp(epoch_ms / 1000)
    return f"{d.year % 100:02d}.{d.month:02d}.{d.day:02d}"


def bbox(ring: list[list[float]]) -> tuple[float, float, float, float]:
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return min(xs), min(ys), max(xs), max(ys)


def overlaps(zone_ring: list[list[float]], perm_ring: list[list[float]]) -> bool:
    """꼭짓점 포함 검사. bbox 로 먼저 걸러 비용을 줄인다."""
    ax0, ay0, ax1, ay1 = bbox(zone_ring)
    bx0, by0, bx1, by1 = bbox(perm_ring)
    if ax1 < bx0 or bx1 < ax0 or ay1 < by0 or by1 < ay0:
        return False
    for p in zone_ring:
        if SZ.point_in_ring((p[0], p[1]), perm_ring):
            return True
    # 허가구역이 구역 안에 통째로 들어앉은 경우
    return any(SZ.point_in_ring((p[0], p[1]), zone_ring) for p in perm_ring)


def run(dry: bool) -> None:
    zones = json.loads(ZONES.read_text(encoding="utf-8"))
    manual = json.loads(MANUAL.read_text(encoding="utf-8"))
    spec_sgg = set(manual.get("speculation_zone_sgg") or [])
    print(f"구역 {len(zones)}건 · 투기과열지구 수기 지정 자치구 {len(spec_sgg)}개")

    by_sgg: dict[str, list[dict]] = {}
    for z in zones:
        by_sgg.setdefault(z["zone_id"].split("-")[1], []).append(z)

    hit_total = 0
    for sgg, group in sorted(by_sgg.items()):
        gu = SZ.DISTRICTS.get(sgg, sgg)
        try:
            polys = SZ.fetch_upis(sgg, LAYER_LAND_PERMIT, with_geom=True)
        except Exception as e:
            print(f"[{gu}] 허가구역 조회 실패: {type(e).__name__}: {e} — 이 구는 건너뛴다", flush=True)
            continue

        parsed = [(SZ.ring_of(p["geom"]), p["props"].get("CREATE_DAT"),
                   p["props"].get("DGM_AR") or 0) for p in polys]
        parsed = [t for t in parsed if len(t[0]) >= 4]
        zone_rings = [(r, d) for r, d, a in parsed if a < WIDE_AREA_M2]
        wide_rings = [(r, d) for r, d, a in parsed if a >= WIDE_AREA_M2]

        hit = 0
        for z in group:
            zr = z["geom_geojson"]["coordinates"][0]
            as_of, scope = None, None
            # 구역 단위 지정이 먼저다 — 있으면 그게 이 구역에 대한 이야기다
            for r, dat in zone_rings:
                if overlaps(zr, r):
                    as_of, scope = yymmdd(dat), "zone"
                    break
            if scope is None:
                for r, dat in wide_rings:
                    if overlaps(zr, r):
                        as_of, scope = yymmdd(dat), "district"
                        break
            if scope == "zone":
                hit += 1
            z["regulations"] = {
                "land_permit": {
                    "applies": scope is not None,
                    "scope": scope,
                    "as_of": as_of,
                    "source_url": LAND_PERMIT_URL if scope else None,
                },
                "speculation_zone": {
                    "applies": sgg in spec_sgg,
                    "as_of": manual.get("as_of") if sgg in spec_sgg else None,
                    "source_url": manual.get("source_url") if sgg in spec_sgg else None,
                },
            }
        hit_total += hit
        print(f"[{gu}] 구역단위 도형 {len(zone_rings):>3} · 전역 {len(wide_rings)} "
              f"· 구역 {len(group):>3} → 구역단위 해당 {hit:>3}", flush=True)
        time.sleep(0.2)

    print(f"\n구역 단위 토지거래허가구역 {hit_total}/{len(zones)}건 "
          f"(나머지는 자치구 전역 지정에만 걸린다)")
    if dry:
        print("(--dry-run: zones.json 미기록)")
        return
    ZONES.write_text(json.dumps(zones, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"zones.json 갱신 → {ZONES}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    run(ap.parse_args().dry_run)
