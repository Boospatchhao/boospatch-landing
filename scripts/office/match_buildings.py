# -*- coding: utf-8 -*-
"""가려진 지번의 실거래를 필지에 맞추고 building 을 채운다.

  python -m scripts.office.match_buildings --gu 11680
  python -m scripts.office.match_buildings --all

왜 필요한가
  실거래 원본은 일반건물과 토지의 지번을 '6**' 처럼 가려서 준다. 동 + 본번 앞자리 +
  본번 자릿수 + 대지면적 + 연면적 + 준공연도로 후보 필지를 좁히고,
  **확인된 후보가 정확히 한 곳일 때만** 건물에 붙인다. 여러 곳이면 버린다 —
  남의 건물에 거래가를 붙이는 것보다 핀을 안 찍는 쪽이 낫다.

순서
  1. 필지 후보: VWorld 연속지적도에서 동 + 본번 앞자리로 시작하는 필지 (도형 면적 ±4%)
  2. 확인: 건물은 건축물대장 표제부 연면적(±1㎡ 또는 0.5%), 토지는 토지특성 면적(±0.5㎡)·지목
  3. 건물 정보: 표제부, 층별개요, 토지특성(용도지역·도로접면·면적·공시지가)

대상
  · 상업업무용 '일반' 거래 (지분 거래 제외) — 집합(호 단위)은 건물 값이 아니라서 붙이지 않는다
  · 토지 거래 중 지목 '대', 지분 아님
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import date

from ._common import (HUB, SEOUL_GU, VWORLD, VWORLD_REFERER, QuotaExceeded, cached, env_key, log, num,
                      office_db, portal_key, raw_db, set_meta)
from ._geo import dongs_of_gu, geom_area_m2, outer_ring, ring_centroid, round_ring, vworld_data
from ._rules import bonbun_digits_ok, classify, far_limit, mask_prefix, norm_zoning, road_class

sys.stdout.reconfigure(encoding="utf-8")

AREA_TOL = 0.03          # 도형 면적과 신고 대지면적의 허용 차이
MAX_CONFIRM = 8          # 한 거래에서 대장으로 확인해 볼 후보 수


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
    """건축물대장. 실패는 None + 사유, 정말 없으면 []"""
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


def land_char(raw, pnu: str) -> tuple[dict | None, str]:
    """토지특성 (가장 최근 기준연도). 없으면 None, ''"""
    key = env_key("VWORLD_API_KEY")
    for year in (date.today().year, date.today().year - 1):
        url = (f"{VWORLD}/ned/data/getLandCharacteristics?pnu={pnu}&stdrYear={year}&format=json"
               f"&numOfRows=10&pageNo=1&domain=localhost&key={key}")
        body, err = cached(raw, "vworld_landchar", f"{pnu}:{year}", url, quota="vworld",
                           referer=VWORLD_REFERER, ok=lambda b: "landCharacteristicss" in b)
        if err:
            return None, err
        rows = (json.loads(body).get("landCharacteristicss") or {}).get("field") or []
        if rows:
            return max(rows, key=lambda r: (r.get("stdrYear", ""), r.get("stdrMt", ""))), ""
    return None, ""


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
    cands = [p for p in ps if bonbun_digits_ok(p["bonbun"], digits)
             and abs(p["area"] - land_area) <= land_area * AREA_TOL]
    if not cands:
        return None, "no_candidate"
    cands.sort(key=lambda p: abs(p["area"] - land_area))
    cands = cands[:MAX_CONFIRM]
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
            confirmed.append((p, True))
    if not confirmed:
        return None, "no_candidate"
    if len(confirmed) > 1:
        return None, "ambiguous"
    return confirmed[0][0], "matched"


# ── 건물 행 ───────────────────────────────────────────────────────────
def ymd(s) -> str | None:
    s = str(s or "").strip()
    return f"{s[:4]}-{s[4:6]}-{s[6:8]}" if len(s) == 8 and s.isdigit() else None


def upsert_building(con, raw, p: dict, dong: dict, gu: str, stats: Counter) -> int | None:
    pnu = p["pnu"]
    row = con.execute("SELECT id FROM building WHERE pnu=?", (pnu,)).fetchone()
    if row:
        return row["id"]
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


def run_gu(con, raw, gu: str, limit: int | None, retry: bool, since: int | None = None) -> dict:
    dongs = {d["name"]: d for d in dongs_of_gu(raw, gu)}
    stats: Counter = Counter()
    for name, d in dongs.items():
        con.execute("UPDATE deal SET dong_code=? WHERE gu_code=? AND dong_name=?", (d["code"], gu, name))
    where = ("gu_code=? AND building_id IS NULL AND is_share=0 AND "
             "((src='nrg' AND bld_type='일반') OR (src='land' AND use_name='대'))")
    if not retry:
        where += " AND (match_note IS NULL OR match_note LIKE 'error:%')"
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
            p, note = find_parcel(raw, deal, dong["code"], stats)
            bid = upsert_building(con, raw, p, dong, gu, stats) if p else None
            if p and bid is None:
                note = "error:building"
        con.execute("UPDATE deal SET building_id=?, match_note=? WHERE id=?", (bid, note, deal["id"]))
        stats[f"{deal['src']}_{note.split(':')[0]}"] += 1
        con.commit()   # 거래마다 커밋 — 여러 구를 동시에 돌려도 서로 오래 잠그지 않는다
        if i % 25 == 0:
            log(f"  {SEOUL_GU[gu]} {i}/{len(deals)} {dict(stats)}")
    con.commit()
    return dict(stats)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--gu", action="append", default=[])
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--retry", action="store_true", help="못 맞춘 거래도 다시 본다")
    ap.add_argument("--since", type=int, help="이 연월(YYYYMM) 이후 거래만")
    a = ap.parse_args()
    gus = list(SEOUL_GU) if a.all else a.gu
    if not gus:
        raise SystemExit("--gu 11680 또는 --all")
    raw, con = raw_db(), office_db()
    try:
        for gu in gus:
            st = run_gu(con, raw, gu, a.limit, a.retry, a.since)
            log(f"{SEOUL_GU[gu]}: {st}")
    except QuotaExceeded as e:
        con.commit()
        log(f"중단: {e}")
    set_meta(con, "matched_at", date.today().isoformat())
    con.commit()
    for r in con.execute("""SELECT gu_code, src, COALESCE(match_note,'미시도') note, COUNT(*) n FROM deal
                            WHERE is_share=0 AND ((src='nrg' AND bld_type='일반') OR (src='land' AND use_name='대'))
                            GROUP BY 1,2,3 ORDER BY 1,2,4 DESC"""):
        log(f"  {r['gu_code']} {r['src']} {r['note']}: {r['n']}")


if __name__ == "__main__":
    main()
