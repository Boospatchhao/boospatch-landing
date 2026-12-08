# -*- coding: utf-8 -*-
"""추정가 오차 검사 — 지난 거래를 가려 놓고 맞혀 보기 (서울 출시 준비 [B])

  python -m scripts.office.eval_estimate            # 전후 비교 + 구별·종류별·금액대별 표
  python -m scripts.office.eval_estimate --md FILE  # 표를 마크다운으로 저장

방식
  · 최근 36개월 거래(일반건물 통매매 + 토지, 지분·해제 제외, 필지를 찾은 것)를 건물 단위로 10묶음으로 나눈다
  · 한 묶음을 통째로 가리고 나머지로 식을 맞춘 뒤, 가린 묶음 중 최근 12개월 거래의 금액을 맞혀 본다
    (같은 건물의 다른 거래도 함께 가려서, 자기 거래를 보고 맞히는 일이 없다)
  · 오차 = |추정가 − 실거래가| ÷ 실거래가. 중앙값으로 본다
  · '전'은 지금까지 쓰던 방식(공시지가 × 주변 배율 중앙값 + 건물분)을 같은 조건으로 다시 계산한 것
"""
from __future__ import annotations

import argparse
import random
import statistics
import sys
from collections import defaultdict

from . import _estimate as E
from ._common import M2_PER_PY, SEOUL_GU, log, office_db
from .build_stats import NEAR_RADIUS_M, MIN_ESTIMATE_SAMPLE, building_value, dist_m, ym_minus

sys.stdout.reconfigure(encoding="utf-8")
FOLDS = E.FOLDS
KIND_KO = {"nls": "근린생활시설", "office": "업무시설", "mixed": "상가주택", "land": "토지", "other": "그 밖의 건물"}
BANDS = [(0, 20e8, "20억 미만"), (20e8, 50e8, "20억~50억"), (50e8, 100e8, "50억~100억"),
         (100e8, 300e8, "100억~300억"), (300e8, 1e18, "300억 이상")]


def old_method(train: list[dict], t: dict, ref_ym: int) -> float | None:
    """지금까지 쓰던 방식: 공시지가 × 주변 거래 배율 중앙값(500m 3건 → 동 5건 → 구 10건) × 대지면적 + 건물분"""
    since = ym_minus(24)
    near, dong, gu = [], [], []
    for x in train:
        if x["src"] != "nrg" or x["ym"] < since or x["bid"] == t["bid"]:
            continue
        ratio = (x["amount"] - building_value(x["total_area"], x["year"], x["ym"] // 100)) / x["land_area"] / x["land_price"]
        if ratio <= 0:
            continue
        if dist_m(t["lat"], t["lng"], x["lat"], x["lng"]) <= NEAR_RADIUS_M:
            near.append(ratio)
        if x["dong"] == t["dong"]:
            dong.append(ratio)
        if x["gu"] == t["gu"]:
            gu.append(ratio)
    pool = near if len(near) >= 3 else dong if len(dong) >= MIN_ESTIMATE_SAMPLE else gu if len(gu) >= 10 else None
    if not pool:
        return None
    bld = 0 if t["kind"] == "land" else building_value(t["total_area"], t["year"], ref_ym // 100)
    return t["land_price"] * statistics.median(pool) * t["land_area"] + bld


def med(xs):
    return statistics.median(xs) if xs else None


def pct(v) -> str:
    return "-" if v is None else f"{v * 100:.1f}%"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--md")
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    con = office_db()
    rows_all = E.load_rows(con, market_only=False)
    rows = [r for r in rows_all if r["amount"] >= E.MIN_RATIO * r["land_area"] * r["land_price"]]
    ref = E.today_ym()
    test_since = ym_minus(12)
    bids = sorted({r["bid"] for r in rows_all})
    random.Random(a.seed).shuffle(bids)
    fold_of = {b: i % FOLDS for i, b in enumerate(bids)}

    variants = {
        "전: 주변 배율 중앙값": None,
        "보정 식만 (1단계)": dict(hedonic=True, local=False),
        "가까운 거래 잔차만 (2단계)": dict(hedonic=False, local=True),
        "후: 보정 식 + 가까운 거래": dict(hedonic=True, local=True),
    }
    errs: dict[str, list[tuple[dict, float]]] = defaultdict(list)
    for f in range(FOLDS):
        train = [r for r in rows if fold_of[r["bid"]] != f]
        test = [r for r in rows if fold_of[r["bid"]] == f and r["ym"] >= test_since]
        models = {k: E.Model(train, ref, **v) for k, v in variants.items() if v}
        for t in test:
            p = old_method(train, t, ref)
            if p:
                errs["전: 주변 배율 중앙값"].append((t, abs(p - t["amount"]) / t["amount"]))
            for k, m in models.items():
                p, _ = m.predict(t)
                errs[k].append((t, abs(p - t["amount"]) / t["amount"]))

    # 걸러내기 전(지금까지 화면에 나가던 조건): 시세 거래로 보기 어려운 것까지 포함해 예전 방식으로
    raw_old = []
    for f in range(FOLDS):
        train = [r for r in rows_all if fold_of[r["bid"]] != f]
        for t in (r for r in rows_all if fold_of[r["bid"]] == f and r["ym"] >= test_since):
            p = old_method(train, t, ref)
            if p:
                raw_old.append(abs(p - t["amount"]) / t["amount"])

    out: list[str] = []
    n_test = len(errs["후: 보정 식 + 가까운 거래"])
    out.append(f"거래 {len(rows_all):,}건(최근 36개월) 중 공시지가 × 대지면적의 80% 에 못 미치는 {len(rows_all) - len(rows):,}건을 빼고 "
               f"{len(rows):,}건으로 식을 맞췄어요. 맞혀 본 거래는 최근 12개월 {n_test:,}건, 건물 단위 {FOLDS}묶음이에요\n")
    out.append(f"걸러내기 전 거래까지 넣고 예전 방식으로 맞히면 중앙값 오차 {pct(med(raw_old))} ({len(raw_old):,}건)\n")
    out.append("| 방식 | 낼 수 있는 거래 | 중앙값 오차 | 오차 15% 안 | 오차 30% 안 |")
    out.append("|---|---:|---:|---:|---:|")
    for k in variants:
        e = [x for _, x in errs[k]]
        out.append(f"| {k} | {len(e):,} | {pct(med(e))} | {pct(sum(x <= .15 for x in e) / len(e))} | {pct(sum(x <= .30 for x in e) / len(e))} |")

    old = {t["id"]: e for t, e in errs["전: 주변 배율 중앙값"]}
    new = errs["후: 보정 식 + 가까운 거래"]

    def table(title: str, key, order=None) -> None:
        g: dict[str, list] = defaultdict(list)
        for t, e in new:
            g[key(t)].append((e, old.get(t["id"])))
        out.append(f"\n**{title}**\n")
        out.append("| 구분 | 거래 수 | 전 | 후 |")
        out.append("|---|---:|---:|---:|")
        for name in (order or sorted(g, key=lambda n: -len(g[n]))):
            if name not in g:
                continue
            v = g[name]
            o = [x for _, x in v if x is not None]
            out.append(f"| {name} | {len(v):,} | {pct(med(o))} | {pct(med([x for x, _ in v]))} |")

    kind_of = lambda t: ("토지 (20평 미만)" if t["land_area"] < E.SMALL_LAND_M2 else "토지 (20평 이상)") if t["kind"] == "land" else KIND_KO.get(t["kind"], t["kind"])
    table("종류별 중앙값 오차", kind_of, ["근린생활시설", "업무시설", "상가주택", "그 밖의 건물", "토지 (20평 이상)", "토지 (20평 미만)"])
    table("금액대별 중앙값 오차", lambda t: next(n for lo, hi, n in BANDS if lo <= t["amount"] < hi), [n for _, _, n in BANDS])
    table("구별 중앙값 오차", lambda t: SEOUL_GU.get(t["gu"], t["gu"]))

    # 보정 항목을 하나씩 뺐을 때 (각 항목이 얼마나 보태는지)
    drops = {"거래 시점(분기)": range(17, 28), "용적(연면적÷대지면적)": [2, 3, 28], "연식": [4, 5, 6], "층수": [7],
             "용도지역": [10, 11, 12, 13, 28], "도로": [9], "대지 크기": [1, 30, 31], "공시지가 수준": [29]}
    base_feat = E.features
    out.append("\n**보정 항목을 하나씩 뺐을 때 중앙값 오차** (클수록 그 항목이 많이 보탠다)\n")
    out.append("| 뺀 항목 | 중앙값 오차 |")
    out.append("|---|---:|")
    for name, cols in drops.items():
        cols = set(cols)
        E.features = lambda r, ref_ym, gus, _c=cols: [0.0 if i in _c else v for i, v in enumerate(base_feat(r, ref_ym, gus))]
        es = []
        for f in range(FOLDS):
            train = [r for r in rows if fold_of[r["bid"]] != f]
            m = E.Model(train, ref)
            for t in (r for r in rows if fold_of[r["bid"]] == f and r["ym"] >= test_since):
                es.append(abs(m.predict(t)[0] - t["amount"]) / t["amount"])
        out.append(f"| {name} | {pct(med(es))} |")
    E.features = base_feat

    bt = E.backtest(rows, ref, a.seed)["summary"]
    names = {"bld": "건물, 주변 거래만으로", "land": "토지 20평 이상, 주변 거래만으로", "land_small": "토지 20평 미만, 주변 거래만으로",
             "bld_prev": "건물, 같은 건물의 지난 거래를 알 때", "land_prev": "토지, 같은 필지의 지난 거래를 알 때"}
    out.append("\n**화면에 나가는 오차 묶음** (같은 건물의 지난 거래를 알면 그 금액에 시세 변화를 반영해 식의 값과 8:2 로 섞는다)\n")
    out.append("| 묶음 | 맞혀 본 거래 | 중앙값 오차 |")
    out.append("|---|---:|---:|")
    for k, nm in names.items():
        if k in bt:
            out.append(f"| {nm} | {bt[k][1]:,} | {pct(bt[k][0])} |")

    text = "\n".join(out)
    log(text)
    if a.md:
        open(a.md, "w", encoding="utf-8").write(text + "\n")


if __name__ == "__main__":
    main()
