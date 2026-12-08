# -*- coding: utf-8 -*-
"""상업업무용·토지 실거래 수집 → office.db deal

  python -m scripts.office.ingest_deals --gu 11680 --months 36
  python -m scripts.office.ingest_deals --all --months 36

원본 XML 은 raw.db 에 (api, 구·연월) 로 저장한다. 지난 달은 다시 부르지 않고,
최근 3개월은 신고·해제가 늦게 들어오므로 하루가 지나면 다시 부른다.
"""
from __future__ import annotations

import argparse
import hashlib
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import date

from ._common import (M2_PER_PY, RTMS_BASE, SEOUL_GU, QuotaExceeded, cached, log, num, office_db,
                      portal_key, raw_db, set_meta)

sys.stdout.reconfigure(encoding="utf-8")

SVC = {
    "nrg": ("RTMSDataSvcNrgTrade", "getRTMSDataSvcNrgTrade"),
    "land": ("RTMSDataSvcLandTrade", "getRTMSDataSvcLandTrade"),
}


def months_back(n: int) -> list[str]:
    today = date.today()
    y, m = today.year, today.month
    out = []
    for _ in range(n):
        out.append(f"{y}{m:02d}")
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return out


def fetch_month(raw, key: str, src: str, gu: str, ym: str, recent: bool) -> tuple[list[dict], str]:
    svc, op = SVC[src]
    items: list[dict] = []
    page = 1
    while True:
        url = (f"{RTMS_BASE}/{svc}/{op}?serviceKey={key}&LAWD_CD={gu}&DEAL_YMD={ym}"
               f"&numOfRows=1000&pageNo={page}")
        body, err = cached(raw, f"rtms_{src}", f"{gu}:{ym}:{page}", url, quota="rtms_land" if src == "land" else "rtms",
                           max_age_days=1 if recent else None,
                           ok=lambda b: "<resultCode>000</resultCode>" in b or "<resultCode>00</resultCode>" in b)
        if err:
            return items, err
        root = ET.fromstring(body)
        got = [{c.tag: (c.text or "").strip() for c in it} for it in root.iter("item")]
        items += got
        total = int(root.findtext(".//totalCount") or 0)
        if len(items) >= total or not got:
            return items, ""
        page += 1


def to_row(src: str, gu: str, d: dict) -> dict | None:
    amount_man = num(d.get("dealAmount"))
    if not amount_man:
        return None
    y, m, dd = d.get("dealYear", ""), d.get("dealMonth", ""), d.get("dealDay", "")
    if not (y and m):
        return None
    amount = int(round(amount_man * 10_000))
    if src == "nrg":
        land_area, bld_area = num(d.get("plottageAr")), num(d.get("buildingAr"))
        use_name = d.get("buildingUse") or None
    else:
        land_area, bld_area = num(d.get("dealArea")), None
        use_name = d.get("jimok") or None
    is_share = 1 if (d.get("shareDealingType") or "").strip() else 0
    cancel = (d.get("cdealDay") or "").strip()
    land_ppy = None
    if land_area and land_area > 0:
        land_ppy = int(round(amount / (land_area / M2_PER_PY)))
    return {
        "src": src, "gu_code": gu, "dong_name": d.get("umdNm", ""),
        "jibun_mask": d.get("jibun") or None,
        "bld_type": d.get("buildingType") or None,
        "use_name": use_name, "land_use": d.get("landUse") or None,
        "deal_ym": int(f"{y}{int(m):02d}"),
        "deal_date": f"{y}-{int(m):02d}-{int(dd or 1):02d}",
        "amount": amount, "land_area": land_area, "bld_area": bld_area,
        "build_year": int(d["buildYear"]) if (d.get("buildYear") or "").isdigit() else None,
        "floor": d.get("floor") or None,
        "deal_kind": d.get("dealingGbn") or None,
        "is_share": is_share, "cancelled": 1 if cancel else 0, "cancel_date": cancel or None,
        "land_ppy": land_ppy,
    }


def stable_key(src: str, gu: str, d: dict, seen: Counter) -> str:
    """원본에 신고 번호가 없다. 해제 여부를 뺀 필드로 해시를 만들고, 완전히 같은 행은 순번을 붙인다"""
    fields = [d.get(k, "") for k in sorted(d) if k not in ("cdealDay", "cdealType")]
    h = hashlib.sha1(("|".join([src, gu] + fields)).encode("utf-8")).hexdigest()[:20]
    seen[h] += 1
    return f"{h}:{seen[h]}"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--gu", action="append", default=[])
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--months", type=int, default=36)
    a = ap.parse_args()
    gus = list(SEOUL_GU) if a.all else a.gu
    if not gus:
        raise SystemExit("--gu 11680 또는 --all")
    key = portal_key("RTMS_API_KEY")
    raw, con = raw_db(), office_db()
    yms = months_back(a.months)
    recent = set(yms[:3])
    report = {}
    try:
        for gu in gus:
            cnt = Counter()
            for src in ("nrg", "land"):
                for ym in yms:
                    items, err = fetch_month(raw, key, src, gu, ym, ym in recent)
                    if err:
                        log(f"  ! {SEOUL_GU.get(gu, gu)} {src} {ym}: {err}")
                        cnt[f"{src}_fail"] += 1
                        continue
                    seen: Counter = Counter()
                    for d in items:
                        row = to_row(src, gu, d)
                        if not row:
                            cnt[f"{src}_skip"] += 1
                            continue
                        row["src_key"] = stable_key(src, gu, d, seen)
                        cur = con.execute("SELECT id FROM deal WHERE src_key=?", (row["src_key"],)).fetchone()
                        if cur:
                            con.execute("UPDATE deal SET cancelled=?, cancel_date=? WHERE id=?",
                                        (row["cancelled"], row["cancel_date"], cur["id"]))
                        else:
                            cols = ",".join(row)
                            con.execute(f"INSERT INTO deal({cols}) VALUES({','.join('?' * len(row))})",
                                        list(row.values()))
                        cnt[src] += 1
                        if src == "nrg":
                            cnt[f"nrg_{row['bld_type']}"] += 1
                con.commit()
            report[gu] = dict(cnt)
            log(f"{SEOUL_GU.get(gu, gu)} {yms[-1]}~{yms[0]}: {dict(cnt)}")
    except QuotaExceeded as e:
        log(f"중단: {e}")
    set_meta(con, "deals_ingested_at", date.today().isoformat())
    set_meta(con, "deals_range", [yms[-1], yms[0]])
    con.commit()
    total = con.execute("SELECT src, COUNT(*) n FROM deal GROUP BY src").fetchall()
    log("DB 합계:", {r["src"]: r["n"] for r in total})


if __name__ == "__main__":
    main()
