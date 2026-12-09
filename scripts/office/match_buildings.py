# -*- coding: utf-8 -*-
"""가려진 지번의 실거래를 필지에 맞추고 building 을 채운다.

  python -m scripts.office.match_buildings --gu 11680
  python -m scripts.office.match_buildings --all

왜 필요한가
  실거래 원본은 일반건물과 토지의 지번을 '6**' 처럼 가려서 준다. 동 + 본번 앞자리 +
  본번 자릿수 + 대지면적 + 연면적 + 준공연도로 후보 필지를 좁히고,
  **확인된 후보가 정확히 한 곳일 때만** 건물에 붙인다. 여러 곳이면 버린다 —
  남의 건물에 거래가를 붙이는 것보다 핀을 안 찍는 쪽이 낫다.

순서 (2026-12-07 매칭률 개선, 다음 작업 [3])
  일반건물
    1. 동 전체 표제부(건축물대장, 동 단위로 한 번 받아 캐시)에서 본번 앞자리·자릿수가 맞는 필지 중
       연면적(±1㎡ 또는 0.5%)과 사용승인 연도가 맞는 필지. 여러 필지에 걸친 건물도 찾는다
    2. 후보가 여럿이면 표제부 대지면적(±1%), 주용도(근린생활·업무 등)로 좁힌다
    3. 그래도 여럿이면 고르지 않고 'ambiguous'(매칭 불확실). 후보 필지는 deal.match_cands 에 남긴다
    4. 표제부로 못 찾으면 예전 방식(연속지적도 도형 면적 → 토지특성 면적 → 표제부 연면적)으로 한 번 더
  토지 (지목 '대')
    1. 연속지적도에서 본번 앞자리가 맞는 필지 중 도형 면적 ±8%, 토지특성 면적 ±0.5㎡·지목 '대'
    2. 여럿이면 용도지역(신고와 토지특성), 공시지가 대비 거래가(0.6~8배)로 좁힌다. 그래도 여럿이면 'ambiguous'
  건물 정보: 표제부, 층별개요, 토지특성(용도지역·도로접면·면적·공시지가)

대상
  · 상업업무용 '일반' 거래 (지분 거래 제외) — 집합(호 단위)은 건물 값이 아니라서 붙이지 않는다
  · 토지 거래 중 지목 '대', 지분 아님
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import sys
from collections import Counter
from datetime import date

from ._common import (DATA, HUB, SEOUL_GU, VWORLD, VWORLD_REFERER, QuotaExceeded, cached, env_key, log, num,
                      office_db, portal_key, raw_db, set_meta)
from . import _bldrgst as br
from ._geo import dongs_of_gu, geom_area_m2, outer_ring, ring_centroid, round_ring, vworld_data
from ._rules import bonbun_digits_ok, classify, far_limit, mask_prefix, norm_zoning, road_class

sys.stdout.reconfigure(encoding="utf-8")

AREA_TOL = 0.03          # 도형 면적과 신고 대지면적의 허용 차이 (일반건물 예전 방식)
LAND_AREA_TOL = 0.08     # 토지: 도형 면적은 넓게 보고 토지특성 면적(±0.5㎡)으로 확인한다
LAND_AREA_MIN_WIN = 10.0 # 토지: 면적 창의 최소 폭(㎡)
LAND_EXTRA_CHECK = 72    # 토지: 후보가 하나만 남으면 면적이 가까운 순으로 여기까지 더 확인해 같은 조건의 필지가 없는지 본다
PRICE_RATIO = (0.6, 8.0) # 토지: 거래 ㎡당 가격 ÷ 공시지가 가 이 범위 밖이면 다른 필지
MAX_CONFIRM = 8          # 한 거래에서 대장으로 확인해 볼 후보 수
ZONE_CHECK_MAX = 10      # 일반건물: 후보가 이 수 이하로 여럿이면 용도지역(토지특성)으로 좁힌다


# ── 원본 조회 (전부 raw.db 캐시) ───────────────────────────────────────
def parcels(raw, dong10: str, prefix: str) -> tuple[list[dict], str]:
    feats, err = vworld_data(raw, "LP_PA_CBND_BUBUN", f"pnu:like:{dong10}{prefix}", geometry=True,
                             cache_key=f"{dong10}{prefix}")
    out = []
    seen: set[str] = set()
    for f in feats:
        p = f["properties"]
        g = f.get("geometry") or {}
        ring = outer_ring(g)
        # 페이지를 넘길 때 같은 필지가 두 번 오기도 한다. 한 번만 센다
        if len(ring) < 4 or p["pnu"] in seen:
            continue
        seen.add(p["pnu"])
        out.append({"pnu": p["pnu"], "bonbun": p.get("bonbun", ""), "bubun": p.get("bubun", ""),
                    "addr": p.get("addr", ""), "area": geom_area_m2(g), "ring": ring})
    return out, err


def hub_items(raw, op: str, pnu: str) -> tuple[list[dict] | None, str]:
    """건축물대장. 실패는 None + 사유, 정말 없으면 [].
    로컬 표(서울시 대장 전체, ingest_bldrgst_seoul.py)가 있으면 API 를 부르지 않는다"""
    if br.available():
        if op == "getBrTitleInfo":
            return br.titles_of_pnu(pnu), ""
        if op == "getBrFlrOulnInfo":
            rows = br.floors_of_pnu(pnu)
            if rows is not None:
                return rows, ""
    key = portal_key("BLDRGST_API_KEY")
    items: list[dict] = []
    page = 1
    while True:
        url = (f"{HUB}/{op}?serviceKey={key}&sigunguCd={pnu[:5]}&bjdongCd={pnu[5:10]}"
               f"&bun={pnu[11:15]}&ji={pnu[15:19]}&numOfRows=100&pageNo={page}&_type=json")
        body, err = cached(raw, f"hub_{op}", f"{pnu}:{page}", url, quota="bldrgst",
                           ok=lambda b: '"resultCode":"00"' in b)
        if err:
            return None, err
        b = json.loads(body)["response"]["body"]
        it = (b.get("items") or {}).get("item") if isinstance(b.get("items"), dict) else None
        got = it if isinstance(it, list) else ([it] if it else [])
        items += got
        if len(items) >= int(b.get("totalCount") or 0) or not got:
            return items, ""
        page += 1


def _landchar_ok(b: str) -> bool:
    """정상 응답: 값이 있거나, 그 해 자료가 없다는 '0건' 응답 (resultCode 빈 값, totalCount 0).
    0건을 오류로 보면 작년 값을 찾아보지도 않고 거래가 오류로 끝난다 (2026-12-08 발견)"""
    if "landCharacteristicss" in b:
        return True
    try:
        r = json.loads(b).get("response") or {}
    except (ValueError, AttributeError):
        return False
    return not r.get("resultCode") and str(r.get("totalCount")) == "0"


def land_char(raw, pnu: str) -> tuple[dict | None, str]:
    """토지특성 (가장 최근 기준연도). 없으면 None, ''"""
    key = env_key("VWORLD_API_KEY")
    for year in (date.today().year, date.today().year - 1):
        url = (f"{VWORLD}/ned/data/getLandCharacteristics?pnu={pnu}&stdrYear={year}&format=json"
               f"&numOfRows=10&pageNo=1&domain=localhost&key={key}")
        body, err = cached(raw, "vworld_landchar", f"{pnu}:{year}", url, quota="vworld",
                           referer=VWORLD_REFERER, ok=_landchar_ok)
        if err:
            return None, err
        rows = (json.loads(body).get("landCharacteristicss") or {}).get("field") or []
        if rows:
            return max(rows, key=lambda r: (r.get("stdrYear", ""), r.get("stdrMt", ""))), ""
    return None, ""


def dong_titles(raw, dong10: str) -> tuple[list[dict] | None, str]:
    """동 전체 표제부 (100건씩 끝까지, raw.db 캐시). 실패는 None + 사유"""
    if br.available():
        return list(br.titles_of_dong(dong10)), ""
    key = portal_key("BLDRGST_API_KEY")
    items: list[dict] = []
    page = 1
    while True:
        url = (f"{HUB}/getBrTitleInfo?serviceKey={key}&sigunguCd={dong10[:5]}&bjdongCd={dong10[5:10]}"
               f"&numOfRows=100&pageNo={page}&_type=json")
        body, err = cached(raw, "hub_dong_title", f"{dong10}:{page}", url, quota="bldrgst", max_age_days=60,
                           ok=lambda b: '"resultCode":"00"' in b)
        if err:
            return None, err
        b = json.loads(body)["response"]["body"]
        it = (b.get("items") or {}).get("item") if isinstance(b.get("items"), dict) else None
        got = it if isinstance(it, list) else ([it] if it else [])
        items += got
        if len(items) >= int(b.get("totalCount") or 0) or not got:
            return items, ""
        page += 1


_TITLE_CACHE: dict[str, dict[str, list[dict]]] = {}


def titles_by_pnu(raw, dong10: str) -> dict[str, list[dict]] | None:
    """동 표제부를 필지(PNU)별로. 대지구분 0(대지)→1, 1(산)→2"""
    if dong10 in _TITLE_CACHE:
        return _TITLE_CACHE[dong10]
    rows, err = dong_titles(raw, dong10)
    if rows is None:
        return None
    out: dict[str, list[dict]] = {}
    for r in rows:
        if "집합" in str(r.get("regstrKindCdNm") or "") or r.get("regstrGbCdNm") == "집합":
            continue
        bun, ji = str(r.get("bun") or "").zfill(4), str(r.get("ji") or "").zfill(4)
        if not bun.strip("0"):
            continue
        san = "2" if str(r.get("platGbCd") or "0") == "1" else "1"
        out.setdefault(f"{dong10}{san}{bun}{ji}", []).append(r)
    _TITLE_CACHE[dong10] = out
    return out


PURPOSE_WORDS = ("근린생활", "업무", "판매", "숙박", "의료", "교육", "주택", "공장", "창고", "위락", "문화", "종교", "노유자", "자동차")


def purpose_ok(deal_use: str | None, titles: list[dict]) -> bool:
    """신고 용도와 표제부 주용도가 같은 계열인지 (모르면 통과)"""
    d = str(deal_use or "")
    words = [w for w in PURPOSE_WORDS if w in d]
    if not words:
        return True
    return any(w in str(t.get("mainPurpsCdNm") or "") for t in titles for w in words)


def find_by_titles(raw, deal, dong10: str, stats: Counter) -> tuple[str | None, str, list[str]]:
    """일반건물: 동 표제부로 필지 찾기. (pnu, note, 후보들)"""
    mp = mask_prefix(deal["jibun_mask"])
    if not mp:
        return None, "skipped:mask", []
    prefix, digits = mp
    bld_area = deal["bld_area"] or 0
    if bld_area <= 0:
        return None, "no_candidate", []
    by = titles_by_pnu(raw, dong10)
    if by is None:
        stats["dong_title_fail"] += 1
        return None, "error:dong_title", []
    tol = max(1.0, bld_area * 0.005)
    cands = []
    for pnu, ts in by.items():
        if not pnu[10:].startswith(prefix) or not bonbun_digits_ok(pnu[11:15], digits):
            continue
        areas = [num(t.get("totArea")) or 0 for t in ts]
        if not (any(abs(a - bld_area) <= tol for a in areas) or abs(sum(areas) - bld_area) <= tol):
            continue
        years = {str(t.get("useAprDay") or "").strip()[:4] for t in ts}
        if deal["build_year"] and str(deal["build_year"]) not in years:
            continue
        cands.append((pnu, ts))
    if len(cands) > 1 and deal["land_area"]:
        la = deal["land_area"]
        near = [(p, ts) for p, ts in cands if any(abs((num(t.get("platArea")) or 0) - la) <= max(1.0, la * 0.01) for t in ts)]
        cands = near or cands
    if len(cands) > 1:
        same = [(p, ts) for p, ts in cands if purpose_ok(deal["use_name"], ts)]
        cands = same or cands
    if 1 < len(cands) <= ZONE_CHECK_MAX and norm_zoning(deal["land_use"]):
        # 신고 용도지역과 토지특성 용도지역이 같은 필지만 남긴다 (실거래 원본에 도로조건 항목은 없다)
        zone = norm_zoning(deal["land_use"])
        kept = []
        for p, ts in cands:
            lc, err = land_char(raw, p)
            if err:
                stats["landchar_fail"] += 1
                return None, "error:landchar", []
            if lc and norm_zoning(lc.get("prposArea1Nm")) == zone:
                kept.append((p, ts))
        if kept:
            stats["zone_narrowed"] += len(kept) < len(cands)
            cands = kept
    if not cands:
        return None, "no_candidate", []
    if len(cands) > 1:
        return None, "ambiguous", [p for p, _ in cands][:10]
    return cands[0][0], "matched", []


def parcel_by_pnu(raw, pnu: str) -> dict | None:
    """연속지적도에서 필지 하나 (지도 도형, 본번·부번)"""
    feats, err = vworld_data(raw, "LP_PA_CBND_BUBUN", f"pnu:=:{pnu}", geometry=True, cache_key=f"pnu:{pnu}")
    for f in feats:
        p, g = f["properties"], f.get("geometry") or {}
        ring = outer_ring(g)
        if len(ring) >= 4:
            return {"pnu": p["pnu"], "bonbun": p.get("bonbun", ""), "bubun": p.get("bubun", ""), "addr": p.get("addr", ""),
                    "area": geom_area_m2(g), "ring": ring}
    return None


# ── 확인 ──────────────────────────────────────────────────────────────
def title_matches(rows: list[dict], bld_area: float, build_year: int | None) -> tuple[bool, bool]:
    """(연면적 일치, 준공연도 일치)"""
    if not rows:
        return False, False
    tol = max(1.0, bld_area * 0.005)
    areas = [num(r.get("totArea")) or 0 for r in rows]
    area_ok = any(abs(a - bld_area) <= tol for a in areas) or abs(sum(areas) - bld_area) <= tol
    years = {str(r.get("useAprDay") or "").strip()[:4] for r in rows}
    year_ok = bool(build_year) and str(build_year) in years
    return area_ok, year_ok


def find_parcel(raw, deal, dong10: str, stats: Counter) -> tuple[dict | None, str]:
    mp = mask_prefix(deal["jibun_mask"])
    if not mp:
        return None, "skipped:mask"
    prefix, digits = mp
    land_area = deal["land_area"]
    if not land_area or land_area <= 0:
        return None, "skipped:no_land_area"
    ps, err = parcels(raw, dong10, prefix)
    if err:
        stats["parcel_fail"] += 1
        return None, "error:parcels"
    is_land = deal["src"] == "land"
    # 토지: 작은 필지는 도형 면적이 대장 면적과 10㎡ 가까이 벌어지기도 해서 창을 최소 10㎡ 로 연다
    win = max(land_area * LAND_AREA_TOL, LAND_AREA_MIN_WIN) if is_land else land_area * AREA_TOL
    cands = [p for p in ps if bonbun_digits_ok(p["bonbun"], digits)
             and abs(p["area"] - land_area) <= win]
    if not cands:
        return None, "no_candidate"
    cands.sort(key=lambda p: abs(p["area"] - land_area))
    limit = MAX_CONFIRM * (3 if is_land else 1)
    rest = cands[limit:LAND_EXTRA_CHECK] if is_land else []
    cands = cands[:limit]
    confirmed = []
    for p in cands:
        # 먼저 토지특성의 필지 면적이 신고 대지면적과 같은지 본다 (±0.5㎡).
        # 건축물대장은 일일 한도가 작아서, 면적이 맞는 필지만 대장으로 확인한다.
        lc, err = land_char(raw, p["pnu"])
        if err:
            stats["landchar_fail"] += 1
            return None, "error:landchar"
        if not lc or abs((num(lc.get("lndpclAr")) or 0) - land_area) > 0.5:
            continue
        if deal["src"] == "nrg":
            rows, err = hub_items(raw, "getBrTitleInfo", p["pnu"])
            if rows is None:
                stats["title_fail"] += 1
                return None, "error:title"
            area_ok, year_ok = title_matches(rows, deal["bld_area"] or 0, deal["build_year"])
            if area_ok and year_ok:
                # 대지면적(도형) + 연면적 + 준공연도가 모두 맞으면 더 찾지 않는다.
                # 같은 동·같은 본번 앞자리에서 셋이 다 겹치는 다른 건물은 사실상 없고,
                # 후보를 끝까지 확인하면 건축물대장 일일 호출 한도를 거래 수의 몇 배로 쓴다.
                return p, "matched"
            if area_ok:
                confirmed.append((p, year_ok))
        elif lc.get("lndcgrCodeNm") == "대":
            confirmed.append((p, lc))
    if not confirmed:
        return None, "no_candidate"
    if is_land:
        # 토지는 정답률을 먼저 본다. 후보가 하나여도 용도지역·공시지가 대비 거래가가 어긋나면 고르지 않는다
        loose = [c[0]["pnu"] for c in confirmed][:10]
        zone = norm_zoning(deal["land_use"])
        per = deal["amount"] / land_area if deal["amount"] and land_area else None

        def fits(lc: dict) -> bool:
            if lc.get("lndcgrCodeNm") != "대" or abs((num(lc.get("lndpclAr")) or 0) - land_area) > 0.5:
                return False
            if zone and norm_zoning(lc.get("prposArea1Nm")) != zone:
                return False
            pc = num(lc.get("pblntfPclnd")) or 0
            return per is None or (pc > 0 and PRICE_RATIO[0] <= per / pc <= PRICE_RATIO[1])

        confirmed = [c for c in confirmed if fits(c[1])]
        # 하나만 남았는데 면적 창 안에 아직 보지 못한 후보가 있으면, 같은 조건에 맞는 필지가 또 있는지 더 본다
        if len(confirmed) == 1:
            for p in rest:
                lc, err = land_char(raw, p["pnu"])
                if err:
                    stats["landchar_fail"] += 1
                    return None, "error:landchar"
                if lc and fits(lc):
                    confirmed.append((p, lc))
                    loose.append(p["pnu"])
                    break
        if not confirmed:
            stats["_cands"] = loose
            return None, "ambiguous"
    if len(confirmed) > 1:
        deal_cands = [c[0]["pnu"] for c in confirmed][:10]
        stats["_cands"] = deal_cands   # run_gu 가 deal.match_cands 에 남긴다
        return None, "ambiguous"
    return confirmed[0][0], "matched"


# ── 건물 행 ───────────────────────────────────────────────────────────
def ymd(s) -> str | None:
    s = str(s or "").strip()
    return f"{s[:4]}-{s[4:6]}-{s[6:8]}" if len(s) == 8 and s.isdigit() else None


def upsert_building(con, raw, p: dict, dong: dict, gu: str, stats: Counter) -> int | None:
    pnu = p["pnu"]
    row = con.execute("SELECT id, light FROM building WHERE pnu=?", (pnu,)).fetchone()
    if row and not row["light"]:
        return row["id"]
    # row 가 있고 light=1 이면 대장만으로 만든 행(build_registry)이다. 거래가 붙었으니 토지특성과 층을 채운다
    titles, err = hub_items(raw, "getBrTitleInfo", pnu)
    if titles is None:
        stats["title_fail"] += 1
        return None
    floors, err = hub_items(raw, "getBrFlrOulnInfo", pnu) if titles else ([], "")
    if floors is None:
        stats["floor_fail"] += 1
        floors = []
    lc, err = land_char(raw, pnu)
    if err:
        stats["landchar_fail"] += 1

    main = max(titles, key=lambda r: num(r.get("totArea")) or 0) if titles else None
    main_pk = main.get("mgmBldrgstPk") if main else None
    main_floors = [f for f in floors if f.get("mgmBldrgstPk") == main_pk] or floors
    kind = classify(main.get("mainPurpsCdNm") if main else None,
                    [f.get("mainPurpsCdNm") or "" for f in main_floors], bool(titles))

    land_area = (num(lc.get("lndpclAr")) if lc else None) or round(p["area"], 1)
    total_area = sum(num(r.get("totArea")) or 0 for r in titles) or None
    zoning = norm_zoning(lc.get("prposArea1Nm") if lc else None)
    # 대장의 건폐율·용적률이 0 이면(옛 대장) 면적으로 계산한다
    bcr = (num(main.get("bcRat")) if main else None) or None
    far = (num(main.get("vlRat")) if main else None) or None
    if main and land_area:
        if not bcr:
            arch = sum(num(r.get("archArea")) or 0 for r in titles)
            bcr = round(arch / land_area * 100, 2) if arch else None
        if not far:
            vl = sum(num(r.get("vlRatEstmTotArea")) or 0 for r in titles)
            far = round(vl / land_area * 100, 2) if vl else None
    parking = elev = None
    if main:
        parking = int(sum((num(r.get(k)) or 0) for r in titles
                          for k in ("indrMechUtcnt", "oudrMechUtcnt", "indrAutoUtcnt", "oudrAutoUtcnt")))
        elev = int(sum((num(r.get(k)) or 0) for r in titles for k in ("rideUseElvtCnt", "emgenUseElvtCnt")))

    bon, bu = p["bonbun"].lstrip("0") or "0", (p["bubun"] or "").lstrip("0")
    san = "산 " if pnu[10] == "2" else ""
    jibun = f"{dong['name']} {san}{bon}" + (f"-{bu}" if bu else "")
    lat, lng = ring_centroid(p["ring"])
    lngs, lats = [q[0] for q in p["ring"]], [q[1] for q in p["ring"]]
    side = lc.get("roadSideCodeNm") if lc else None
    if row:
        bid = row["id"]
        con.execute(
            """UPDATE building SET kind=?, land_area=?, zoning=?, bcr=?, far=?, far_limit=?, road_side=?, road_class=?,
                 land_price=COALESCE(?, land_price), light=0, fa_b=NULL, fa_1=NULL, fa_2=NULL, fa_3=NULL WHERE id=?""",
            (kind, land_area, zoning, bcr, far, far_limit(zoning), side, road_class(side),
             int(num(lc.get("pblntfPclnd")) or 0) or None if lc else None, bid))
        con.execute("DELETE FROM building_floor WHERE building_id=?", (bid,))
        for f in main_floors:
            con.execute("INSERT INTO building_floor VALUES(?,?,?,?,?,?)",
                        (bid, "B" if str(f.get("flrGbCd")) == "10" else "G", int(num(f.get("flrNo")) or 0),
                         (f.get("flrNoNm") or "").strip() or None, num(f.get("area")),
                         (f.get("mainPurpsCdNm") or f.get("etcPurps") or "").strip() or None))
        stats["building_filled"] += 1
        return bid
    cur = con.execute(
        """INSERT INTO building(pnu,jibun,jibun_addr,road_addr,name,gu_code,dong_code,dong_name,kind,
             land_area,total_area,zoning,main_use,floors_up,floors_down,approved_date,bcr,far,far_limit,
             parking,elevators,road_side,road_class,violation,lat,lng,polygon,land_price)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (pnu, jibun, f"서울특별시 {SEOUL_GU[gu]} {jibun}",
         (main.get("newPlatPlc") or "").strip() or None if main else None,
         (main.get("bldNm") or "").strip() or None if main else None,
         gu, dong["code"], dong["name"], kind, land_area, total_area, zoning,
         (main.get("mainPurpsCdNm") or None) if main else (lc.get("lndcgrCodeNm") if lc else None),
         int(num(main.get("grndFlrCnt")) or 0) if main else None,
         int(num(main.get("ugrndFlrCnt")) or 0) if main else None,
         ymd(main.get("useAprDay")) if main else None,
         bcr, far, far_limit(zoning), parking, elev, side, road_class(side), None,
         round(lat, 7), round(lng, 7), json.dumps(round_ring(p["ring"])),
         int(num(lc.get("pblntfPclnd")) or 0) or None if lc else None))
    bid = cur.lastrowid
    con.execute("INSERT INTO building_rtree VALUES(?,?,?,?,?)", (bid, min(lngs), max(lngs), min(lats), max(lats)))
    for f in main_floors:
        con.execute("INSERT INTO building_floor VALUES(?,?,?,?,?,?)",
                    (bid, "B" if str(f.get("flrGbCd")) == "10" else "G", int(num(f.get("flrNo")) or 0),
                     (f.get("flrNoNm") or "").strip() or None, num(f.get("area")),
                     (f.get("mainPurpsCdNm") or f.get("etcPurps") or "").strip() or None))
    stats[f"building_{kind}"] += 1
    return bid


def con_parcel(con, pnu: str) -> dict | None:
    """이미 building 에 있는 필지면 도형을 다시 받지 않는다"""
    r = con.execute("SELECT pnu, polygon FROM building WHERE pnu=?", (pnu,)).fetchone()
    if not r or not r["polygon"]:
        return None
    ring = json.loads(r["polygon"])
    return {"pnu": pnu, "bonbun": pnu[11:15], "bubun": pnu[15:19], "addr": "", "area": 0, "ring": ring}


def run_gu(con, raw, gu: str, limit: int | None, retry: bool, since: int | None = None,
           src: str | None = None, redo: bool = False, pending: bool = False) -> dict:
    dongs = {d["name"]: d for d in dongs_of_gu(raw, gu)}
    stats: Counter = Counter()
    for name, d in dongs.items():
        con.execute("UPDATE deal SET dong_code=? WHERE gu_code=? AND dong_name=?", (d["code"], gu, name))
    where = ("gu_code=? AND is_share=0 AND "
             "((src='nrg' AND bld_type='일반') OR (src='land' AND use_name='대'))")
    # 기본: 아직 안 본 거래만. pending: 오류 거래 + 재매칭 대기(rematch=1, 규칙을 바꿨을 때 --queue 로 넣는다)
    # retry: 못 맞춘 거래 전부. redo: 이미 맞춘 거래도 지금 규칙으로 다시 본다. 못 고르면 건물 연결을 푼다
    if pending:     # 매일 수집의 '오류 거래 재시도 + 대기 중인 재매칭' 단계
        where += " AND ((building_id IS NULL AND match_note LIKE 'error:%') OR rematch=1)"
    elif retry and not redo:
        where += " AND building_id IS NULL"
    elif not redo:
        where += " AND building_id IS NULL AND match_note IS NULL"
    if src:
        where += f" AND src='{'land' if src == 'land' else 'nrg'}'"
    if since:
        where += f" AND deal_ym>={int(since)}"
    deals = con.execute(f"SELECT * FROM deal WHERE {where} ORDER BY deal_date DESC", (gu,)).fetchall()
    if limit:
        deals = deals[:limit]
    for i, deal in enumerate(deals, 1):
        dong = dongs.get(deal["dong_name"])
        if not dong:
            note, bid = "skipped:dong", None
        else:
            p, cands = None, []
            stats.pop("_cands", None)
            note = ""
            if deal["src"] == "nrg":
                pnu, note, cands = find_by_titles(raw, deal, dong["code"], stats)
                if pnu:
                    p = con_parcel(con, pnu) or parcel_by_pnu(raw, pnu)
                    if not p:
                        note = "error:parcel"
            if not p and note not in ("ambiguous",) and not note.startswith("error"):
                p, note = find_parcel(raw, deal, dong["code"], stats)   # 예전 방식으로 한 번 더
                cands = stats.pop("_cands", []) if note == "ambiguous" else cands
            bid = upsert_building(con, raw, p, dong, gu, stats) if p else None
            if p and bid is None:
                note = "error:building"
            con.execute("UPDATE deal SET match_cands=? WHERE id=?", (json.dumps(cands) if cands else None, deal["id"]))
        # 오류로 끝나면 재매칭 대기를 그대로 둔다 (다음 실행에서 다시)
        con.execute("UPDATE deal SET building_id=?, match_note=?, rematch=? WHERE id=?",
                    (bid, note, 1 if deal["rematch"] and note.startswith("error") else 0, deal["id"]))
        stats[f"{deal['src']}_{note.split(':')[0]}"] += 1
        con.commit()   # 거래마다 커밋 — 여러 구를 동시에 돌려도 서로 오래 잠그지 않는다
        if i % 25 == 0:
            log(f"  {SEOUL_GU[gu]} {i}/{len(deals)} {dict(stats)}")
    con.commit()
    return dict(stats)


def prune_orphans(con) -> int:
    """다시 매칭에서 연결이 풀려 거래가 하나도 없는 건물을 지운다.
    사진·임대료 제보·현장조사가 붙은 건물은 남긴다 (사람이 넣은 자료)"""
    keep: set[int] = set()
    user = DATA / "office_user.db"
    if user.exists():
        u = sqlite3.connect(user, timeout=60)
        tables = {r[0] for r in u.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        for t in ("building_photo", "rent_report", "rent_survey"):
            if t in tables:
                keep |= {r[0] for r in u.execute(f"SELECT DISTINCT building_id FROM {t}") if r[0] is not None}
        u.close()
    keep |= {r[0] for r in con.execute("SELECT DISTINCT building_id FROM rent_survey")}
    # 대장 기준으로 핀을 찍는 건물(reg=1, build_registry)은 거래가 없어도 남긴다 (2026-12-09 대표 지시)
    has_reg = any(r[1] == "reg" for r in con.execute("PRAGMA table_info(building)"))
    ids = [r[0] for r in con.execute(
        "SELECT id FROM building b WHERE NOT EXISTS (SELECT 1 FROM deal d WHERE d.building_id=b.id)"
        + (" AND b.reg=0" if has_reg else "")) if r[0] not in keep]
    for bid in ids:
        for t, col in (("building_floor", "building_id"), ("building_estimate", "building_id"), ("building_tenant", "building_id"),
                       ("building_area_link", "building_id"), ("building_trade", "building_id"), ("building_rtree", "id"),
                       ("building", "id")):
            try:
                con.execute(f"DELETE FROM {t} WHERE {col}=?", (bid,))
            except sqlite3.OperationalError:   # 그 표가 없거나 열 이름이 다르면 넘어간다
                pass
    con.commit()
    return len(ids)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--gu", action="append", default=[])
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--retry", action="store_true", help="못 맞춘 거래도 다시 본다")
    ap.add_argument("--since", type=int, help="이 연월(YYYYMM) 이후 거래만")
    ap.add_argument("--src", choices=["nrg", "land"], help="한 종류만")
    ap.add_argument("--redo", action="store_true", help="이미 맞춘 거래도 지금 규칙으로 다시 본다 (--retry 와 같이)")
    ap.add_argument("--pending", action="store_true", help="오류 거래와 재매칭 대기만 본다")
    ap.add_argument("--queue",choices=["nrg", "land", "all"],
                    help="이미 맞춘 거래를 재매칭 대기에 넣기만 한다 (규칙을 바꿨을 때). 매일 수집이 한도 안에서 조금씩 처리한다")
    a = ap.parse_args()
    raw, con = raw_db(), office_db()
    cols = [r[1] for r in con.execute("PRAGMA table_info(deal)")]
    if "match_cands" not in cols:
        con.execute("ALTER TABLE deal ADD COLUMN match_cands TEXT")   # 매칭 불확실일 때 후보 필지들
    if "rematch" not in cols:
        con.execute("ALTER TABLE deal ADD COLUMN rematch INTEGER NOT NULL DEFAULT 0")   # 1 = 재매칭 대기
    if a.queue:
        src = "" if a.queue == "all" else f" AND src='{a.queue}'"
        n = con.execute(f"UPDATE deal SET rematch=1 WHERE building_id IS NOT NULL{src}").rowcount
        con.commit()
        log(f"재매칭 대기에 {n:,}건 넣었어요")
        return
    gus = list(SEOUL_GU) if a.all else a.gu
    if not gus:
        raise SystemExit("--gu 11680 또는 --all")
    try:
        # 대기 처리는 일반건물을 먼저 — 토지는 필지마다 토지특성을 여러 번 불러 하루 몫을 많이 쓴다
        srcs = [a.src] if a.src or not a.pending else ["nrg", "land"]
        for s in srcs:
            for gu in gus:
                st = run_gu(con, raw, gu, a.limit, a.retry or a.redo, a.since, s, a.redo, a.pending)
                log(f"{SEOUL_GU[gu]}{f' ({s})' if s else ''}: {st}")
    except QuotaExceeded as e:
        con.commit()
        log(f"중단: {e}")
    gone = prune_orphans(con)
    if gone:
        log(f"거래가 없어진 건물 {gone}곳을 지웠어요")
    set_meta(con, "matched_at", date.today().isoformat())
    con.commit()
    for r in con.execute("""SELECT gu_code, src, COALESCE(match_note,'미시도') note, COUNT(*) n FROM deal
                            WHERE is_share=0 AND ((src='nrg' AND bld_type='일반') OR (src='land' AND use_name='대'))
                            GROUP BY 1,2,3 ORDER BY 1,2,4 DESC"""):
        log(f"  {r['gu_code']} {r['src']} {r['note']}: {r['n']}")


if __name__ == "__main__":
    main()
