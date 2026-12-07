# -*- coding: utf-8 -*-
"""판정 규칙 — 건물 종류, 도로, 용적률 한도, 가려진 지번 풀이. 외부 호출 없는 순수 함수."""
from __future__ import annotations

import re

HOUSING = ("단독주택", "다가구주택", "다중주택", "공동주택", "다세대주택", "연립주택", "아파트", "주택")


def classify(main_use: str | None, floor_uses: list[str], has_building: bool) -> str:
    """기획서 4-2. nls(근린생활) | office(업무) | mixed(상가주택) | land(토지) | other"""
    if not has_building:
        return "land"
    main = main_use or ""
    uses = [u or "" for u in floor_uses]
    has_house = any(any(h in u for h in HOUSING) for u in uses)
    has_nls = "근린생활" in main or any("근린생활" in u for u in uses)
    main_house = any(h in main for h in HOUSING)
    if has_house and has_nls:
        return "mixed"
    if main_house:
        return "other"
    if "근린생활" in main:
        return "nls"
    if "업무" in main:
        return "office"
    return "other"


def road_class(road_side: str | None) -> str | None:
    """토지특성 도로접면 → main(대로변: 광대로·중로에 접함) | back(이면도로: 소로·세로)"""
    s = road_side or ""
    if not s or s == "지정되지않음":
        return None
    if s.startswith("광대") or s.startswith("중로"):
        return "main"
    if s.startswith("소로") or s.startswith("세로") or s.startswith("세각") or s == "맹지":
        return "back"
    return None


# 서울특별시 도시계획 조례 제55조 (용도지역 안에서의 용적률, %)
FAR_LIMIT = {
    "제1종전용주거지역": 100, "제2종전용주거지역": 120,
    "제1종일반주거지역": 150, "제2종일반주거지역": 200, "제3종일반주거지역": 250,
    "준주거지역": 400,
    "중심상업지역": 1000, "일반상업지역": 800, "근린상업지역": 600, "유통상업지역": 600,
    "전용공업지역": 200, "일반공업지역": 200, "준공업지역": 400,
    "보전녹지지역": 50, "생산녹지지역": 50, "자연녹지지역": 50,
}


def far_limit(zoning: str | None) -> int | None:
    z = (zoning or "").strip()
    if z in FAR_LIMIT:
        return FAR_LIMIT[z]
    if z and z + "지역" in FAR_LIMIT:
        return FAR_LIMIT[z + "지역"]
    return None


def norm_zoning(z: str | None) -> str | None:
    """실거래 원본은 '제2종일반주거', 토지특성은 '제2종일반주거지역'. 뒤쪽으로 맞춘다"""
    z = (z or "").strip()
    if not z or z == "지정되지않음":
        return None
    if z.endswith("지역") or z.endswith("구역"):
        return z
    return z + "지역"


MASK_RE = re.compile(r"^(산)?(\d+)(\*+)$")


def mask_prefix(mask: str | None) -> tuple[str, int] | None:
    """가려진 지번 → (PNU 의 대지구분 1자리 + 본번 앞자리, 본번 자릿수).

    '6**' 는 본번이 600~699 라는 뜻이다. 본번은 PNU 에서 4자리로 0 을 채우므로
    '1' + '06' 으로 시작하는 필지가 후보다.
    별표 하나뿐인 '*' 는 본번이 한 자리(1~9)라는 뜻이다 — 한 자리 본번은 보여 줄 앞자리가 곧 전부라 통째로 가린다.
    (2026-12-08 확인: 대상 거래 중 '*' 비율 4.5%, 서울 일반건축물 대장 중 본번 한 자리 비율 4.58%)
    """
    s = (mask or "").strip()
    if s in ("*", "산*"):
        return ("2" if s.startswith("산") else "1") + "000", 1
    m = MASK_RE.match(s)
    if not m:
        return None
    san, known, stars = m.groups()
    digits = len(known) + len(stars)
    if digits > 4:
        return None
    return ("2" if san else "1") + "0" * (4 - digits) + known, digits


def bonbun_digits_ok(bonbun: str, digits: int) -> bool:
    b = (bonbun or "").lstrip("0")
    return len(b) == digits
