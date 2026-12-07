# -*- coding: utf-8 -*-
"""수집기 규칙 자체 검사 (외부 호출 없음).  python -m scripts.office.selftest"""
from __future__ import annotations

import sys

from ._geo import ring_area_m2, ring_centroid
from ._rules import bonbun_digits_ok, classify, far_limit, mask_prefix, norm_zoning, road_class
from .build_stats import building_value, residual_rate, ym_minus
from .match_buildings import title_matches

sys.stdout.reconfigure(encoding="utf-8")


def main() -> None:
    # 가려진 지번
    assert mask_prefix("6**") == ("106", 3)
    assert mask_prefix("1*") == ("1001", 2)
    assert mask_prefix("1***") == ("11", 4)
    assert mask_prefix("산9**") == ("209", 3)
    assert mask_prefix("*") == ("1000", 1) and mask_prefix("산*") == ("2000", 1)   # 본번 한 자리(1~9)
    assert mask_prefix("") is None and mask_prefix("12-3") is None
    assert bonbun_digits_ok("0649", 3) and not bonbun_digits_ok("0064", 3)

    # 건물 종류 (기획서 4-2)
    assert classify("제2종근린생활시설", ["제2종근린생활시설"], True) == "nls"
    assert classify("제1종근린생활시설", [], True) == "nls"
    assert classify("업무시설", ["업무시설", "제1종근린생활시설"], True) == "office"
    assert classify("제2종근린생활시설", ["제2종근린생활시설", "단독주택"], True) == "mixed"
    assert classify("단독주택", ["제1종근린생활시설", "다가구주택"], True) == "mixed"
    assert classify("단독주택", ["단독주택"], True) == "other"
    assert classify("숙박시설", [], True) == "other"
    assert classify(None, [], False) == "land"

    # 도로, 용적률 한도, 용도지역 이름
    assert road_class("광대소각") == "main" and road_class("중로한면") == "main"
    assert road_class("소로한면") == "back" and road_class("세로각지(가)") == "back"
    assert road_class(None) is None and road_class("지정되지않음") is None
    assert far_limit("제2종일반주거지역") == 200 and far_limit("일반상업") == 800 and far_limit("?") is None
    assert norm_zoning("제2종일반주거") == "제2종일반주거지역" and norm_zoning("지정되지않음") is None

    # 대장 확인
    rows = [{"totArea": 797.15, "useAprDay": "19860909"}]
    assert title_matches(rows, 797.15, 1986) == (True, True)
    assert title_matches(rows, 797.9, 1990) == (True, False)
    assert title_matches(rows, 820.0, 1986) == (False, True)
    assert title_matches([{"totArea": 400}, {"totArea": 100}], 500.0, None) == (True, False)
    assert title_matches([], 100.0, 2000) == (False, False)

    # 면적: 위도 37.5 에서 가로 약 20m × 세로 약 10m
    ring = [[127.0, 37.5], [127.000226, 37.5], [127.000226, 37.50009], [127.0, 37.50009], [127.0, 37.5]]
    assert 195 < abs(ring_area_m2(ring)) < 205, ring_area_m2(ring)
    lat, lng = ring_centroid(ring)
    assert abs(lat - 37.500045) < 1e-6 and abs(lng - 127.000113) < 1e-6

    # 건물분
    assert residual_rate(2026, 2026) == 1 and residual_rate(2006, 2026) == 0.5
    assert residual_rate(1970, 2026) == 0.10 and residual_rate(None, 2026) == 0.10
    assert building_value(1000, 2006, 2026) == 425_000_000 and building_value(None, 2000, 2026) == 0
    from datetime import date
    assert ym_minus(12, date(2026, 12, 4)) == 202512 and ym_minus(1, date(2026, 1, 15)) == 202512
    print("ok")


if __name__ == "__main__":
    main()
