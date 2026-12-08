# -*- coding: utf-8 -*-
"""추정가 변경 검증 — '종류가 다른 신고도 지난 거래로 쓰기'로 기준이 바뀐 건물 (2026-12-08 대표 지시 4번)

  python -m scripts.office.check_cross_anchor [--top 10] [--md FILE]

건물이 있는 필지가 토지로 신고된 거래(또는 반대)를 지난 거래로 쓰면 추정가가 얼마나 달라지는지,
차이가 큰 순서로 뽑아 기준 거래와 건축물대장 상태를 같이 보여준다.
  · 전: 같은 종류의 지난 거래가 있으면 그것, 없으면 식의 값 (OFFICE_EST_CROSS_ANCHOR=0)
  · 후: 종류를 가리지 않은 가장 최근 거래 (기본)
  · 건축물대장: 서울시 대장 표(bldrgst.db)는 지금 살아 있는 대장만 있다. 말소·철거 대장은 받지 않는다.
    그래서 "지금 대장이 있는지, 사용승인일이 거래일보다 앞인지 뒤인지"로 본다
"""
from __future__ import annotations

import argparse
import sys
from datetime import date

from . import _bldrgst as br
from . import _estimate as E
from ._common import log, office_db

sys.stdout.reconfigure(encoding="utf-8")


def eok(v: float) -> str:
    return f"{v / 1e8:.1f}억"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--top", type=int, default=10)
    ap.add_argument("--md")
    a = ap.parse_args()
    con = office_db()
    ref = E.today_ym()
    rows = E.load_rows(con, ref)
    model = E.Model(rows, ref)
    same, anyk = E.last_deals(rows)
    changed = []
    for b in con.execute("SELECT * FROM building").fetchall():
        if not (b["land_area"] and b["land_price"]):
            continue
        is_land = b["kind"] == "land"
        old_prev, new_prev = E.pick_prev(same, anyk, b["id"], b["kind"], False), E.pick_prev(same, anyk, b["id"], b["kind"], True)
        if old_prev is new_prev or (old_prev and new_prev and old_prev["id"] == new_prev["id"]):
            continue
        q = {"bid": b["id"], "gu": b["gu_code"], "kind": b["kind"], "land_area": b["land_area"],
             "total_area": None if is_land else b["total_area"],
             "year": int(b["approved_date"][:4]) if b["approved_date"] and not is_land else None,
             "floors": b["floors_up"], "zoning": b["zoning"], "road_class": b["road_class"],
             "lat": b["lat"], "lng": b["lng"], "land_price": b["land_price"], "ym": ref}
        old = E.anchored(model, q, old_prev) if old_prev else model.predict(q)[0]
        new = E.anchored(model, q, new_prev) if new_prev else model.predict(q)[0]
        changed.append((abs(new / old - 1) if new < old else abs(old / new - 1), b, old, new, old_prev, new_prev))
    changed.sort(key=lambda x: -x[0])
    out = [f"기준이 바뀐 건물 {len(changed)}곳 (지금 DB 기준). 차이가 큰 순서 {a.top}곳\n",
           "| 지번 | 건물 종류 | 이전 추정가 (기준) | 새 추정가 | 기준이 된 거래 (일자 · 금액 · 신고 유형 · 면적) | 그때 건물 | 건축물대장 (지금) | 같은 필지의 다른 신고 |",
           "|---|---|---:|---:|---|---|---|---|"]
    kinds = {"nls": "근린생활시설", "office": "업무시설", "mixed": "상가주택", "land": "토지", "other": "그 밖의 건물"}
    for _, b, old, new, op, np_ in changed[: a.top]:
        d = con.execute("SELECT deal_date, amount, src, bld_type, use_name, cancelled, land_area FROM deal WHERE id=?", (np_["id"],)).fetchone()
        titles = br.titles_of_pnu(b["pnu"]) if br.available() else []
        appr = sorted(str(t.get("useAprDay") or "") for t in titles if str(t.get("useAprDay") or "").strip())
        deal_day = d["deal_date"].replace("-", "")
        if not titles:
            reg, then = "대장 없음 (지금 건물 없음)", "지금 대장이 없어 알 수 없음"
        else:
            first = appr[0] if appr else ""
            reg = f"{len(titles)}동, 사용승인 {first[:4] + '-' + first[4:6] if first else '날짜 없음'}"
            then = "알 수 없음" if not first else ("있었음 (지금도 같은 대장)" if first < deal_day else "거래 뒤 새로 지음 (그때 건물은 철거된 것으로 보임)")
        others = con.execute("""SELECT deal_date, amount, src, cancelled FROM deal WHERE building_id=? AND id<>? ORDER BY deal_date""",
                             (b["id"], np_["id"])).fetchall()
        oth = ", ".join(f"{o['deal_date']} {eok(o['amount'])} {'토지' if o['src'] == 'land' else '건물'}{' 해제' if o['cancelled'] else ''}" for o in others) or "-"
        basis_old = f"같은 종류 지난 거래 {op['ym']}" if op else "식의 값(주변 거래)"
        out.append(f"| {b['jibun']} | {kinds.get(b['kind'], b['kind'])} | {eok(old)} ({basis_old}) | {eok(new)} | "
                   f"{d['deal_date']} · {eok(d['amount'])} · {'토지' if d['src'] == 'land' else '상업업무용 일반'} · 거래면적 {d['land_area']:.0f}㎡ / 필지 {b['land_area']:.0f}㎡ | {then} | {reg} | {oth} |")
    # 전체 분포
    up = sum(1 for c in changed if c[3] > c[2])
    out.append(f"\n- 새 추정가가 오른 곳 {up}, 내린 곳 {len(changed) - up}. 차이 30% 넘는 곳 {sum(1 for c in changed if c[0] > 0.3)}, 50% 넘는 곳 {sum(1 for c in changed if c[0] > 0.5)}")
    kinds_n: dict[str, int] = {}
    for c in changed:
        k = f"{kinds.get(c[1]['kind'])} ← {'토지' if c[5]['kind'] == 'land' else '건물'} 신고"
        kinds_n[k] = kinds_n.get(k, 0) + 1
    out.append("- 조합: " + ", ".join(f"{k} {v}곳" for k, v in sorted(kinds_n.items(), key=lambda x: -x[1])))
    text = "\n".join(out)
    log(text)
    if a.md:
        open(a.md, "w", encoding="utf-8").write(text + "\n")


if __name__ == "__main__":
    main()
