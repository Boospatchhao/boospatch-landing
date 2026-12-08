# -*- coding: utf-8 -*-
"""추정가 모델 (2026-12-08, 서울 출시 준비 [B])

  log(거래금액 ÷ (대지면적 × 개별공시지가)) 를 건물·필지 특성으로 설명하는 식을 서울 전체 거래로 맞추고(1단계),
  가까운 거래들이 그 식에서 벗어난 정도(잔차)의 중앙값을 더한다(2단계).

  1단계 보정 항목: 거래 시점(분기), 용적(연면적 ÷ 대지면적), 연식, 층수, 용도지역, 건물 종류, 도로, 대지 크기, 구
  2단계: 반경 안 가까운 거래 잔차의 중앙값 × 줄임 계수 (표본이 적을수록 덜 믿는다)

build_stats.py(실제 값)와 eval_estimate.py(가려 놓고 맞혀 보기)가 같은 코드를 쓴다.
"""
from __future__ import annotations

import math
import os
from datetime import date

import numpy as np

ZG = ("com", "semi", "res", "ind", "etc")
KINDS = ("nls", "office", "mixed", "land", "other")
NEAR_M = 700          # 2단계: 이 반경 안의 거래를 본다
NEAR_MAX = 12         # 가까운 순으로 최대 몇 건
SHRINK_K = 2.0        # 잔차 줄임: n / (n + K)
RIDGE = 1.0
SMALL_LAND_M2 = 66     # 이보다 작은 토지(20평 미만)는 자투리땅·도로 지분이 많아 따로 본다
MIN_RATIO = 0.8        # 거래금액이 공시지가 × 대지면적의 80% 에도 못 미치면 시세 거래가 아닌 것으로 보고 뺀다
TRIM = 1.0            # 1차로 맞춘 뒤 |잔차| 가 이보다 큰 거래(특수 거래로 본다)는 빼고 다시 맞춘다
HALF_LIFE_M = 12      # 2단계에서 오래된 거래일수록 덜 믿는다 (가중 중앙값의 반감기, 개월)


def zoning_group(z: str | None) -> str:
    z = z or ""
    return "com" if "상업" in z else "semi" if "준주거" in z else "res" if "주거" in z else "ind" if "공업" in z else "etc"


def months_between(ym: int, ref_ym: int) -> int:
    return (ref_ym // 100 - ym // 100) * 12 + (ref_ym % 100 - ym % 100)


def features(r: dict, ref_ym: int, gus: list[str]) -> list[float]:
    """r: land_area, total_area, year(준공), floors, zoning, kind, road_class, gu, ym(거래 시점)"""
    la = max(r["land_area"], 1.0)
    is_land = r["kind"] == "land" or not r.get("total_area")
    far = 0.0 if is_land else min(r["total_area"] / la, 15.0)
    age = 0.0 if is_land or not r.get("year") else min(max(r["ym"] // 100 - r["year"], 0), 60)
    no_year = 0.0 if is_land or r.get("year") else 1.0
    fl = 0.0 if is_land else float(min(r.get("floors") or 0, 30))
    q = min(months_between(r["ym"], ref_ym) // 3, 11)          # 분기 (0 = 가장 최근)
    x = [1.0, math.log(la), far, math.log1p(far), age / 10, (age / 10) ** 2, no_year, math.log1p(fl),
         1.0 if is_land else 0.0, 1.0 if r.get("road_class") == "main" else 0.0]
    zg = zoning_group(r.get("zoning"))
    x += [1.0 if zg == z else 0.0 for z in ZG[1:]]
    x += [1.0 if r["kind"] == k else 0.0 for k in KINDS[1:3]] + [1.0 if r["kind"] == "other" else 0.0]
    x += [1.0 if q == i else 0.0 for i in range(1, 12)]
    x += [far if zg == "com" else 0.0]                         # 상업지역은 용적이 값에 더 크게 실린다
    x += [math.log(r["land_price"] / 1e7)]                     # 공시지가 수준 (비싼 땅일수록 배율이 다르다)
    x += [math.log(la) if is_land else 0.0, 1.0 if is_land and la < SMALL_LAND_M2 else 0.0]   # 토지는 크기 영향이 다르다
    x += [1.0 if r["gu"] == g else 0.0 for g in gus[1:]]
    return x


def target(r: dict) -> float:
    return math.log(r["amount"] / (r["land_area"] * r["land_price"]))


def _ridge(X: np.ndarray, y: np.ndarray) -> np.ndarray:
    pen = RIDGE * np.eye(X.shape[1])
    pen[0, 0] = 0
    return np.linalg.solve(X.T @ X + pen, X.T @ y)


class Model:
    def __init__(self, rows: list[dict], ref_ym: int, *, hedonic: bool = True, local: bool = True):
        """rows: 학습 거래 (amount, land_price, lat, lng 포함)"""
        self.ref_ym, self.hedonic, self.local = ref_ym, hedonic, local
        self.gus = sorted({r["gu"] for r in rows})
        self.rows = rows
        y = np.array([target(r) for r in rows])
        if hedonic:
            X = np.array([features(r, ref_ym, self.gus) for r in rows])
            w = _ridge(X, y)
            keep = np.abs(y - X @ w) <= TRIM
            self.w = _ridge(X[keep], y[keep])
            res = y - X @ self.w
        else:
            self.w = None
            res = y - float(np.median(y))
            self.base = float(np.median(y))
        self.res = res
        self.lat = np.array([r["lat"] for r in rows])
        self.lng = np.array([r["lng"] for r in rows])
        self.age_m = np.array([months_between(r["ym"], ref_ym) for r in rows])
        self.bid = np.array([r.get("bid") or -1 for r in rows])
        self.sigma = float(np.median(np.abs(res)))

    def _local(self, r: dict) -> tuple[float, int]:
        dy = (self.lat - r["lat"]) * 111_000
        dx = (self.lng - r["lng"]) * 111_000 * math.cos(math.radians(r["lat"]))
        d = np.hypot(dx, dy)
        ok = (d <= NEAR_M) & (self.bid != (r.get("bid") or -2)) & (np.abs(self.res) <= TRIM)
        idx = np.where(ok)[0]
        if len(idx) == 0:
            return 0.0, 0
        idx = idx[np.argsort(d[idx])][:NEAR_MAX]
        wt = 0.5 ** (self.age_m[idx] / HALF_LIFE_M) / (1 + d[idx] / 300)
        order = np.argsort(self.res[idx])
        cum = np.cumsum(wt[order])
        med = float(self.res[idx][order][np.searchsorted(cum, cum[-1] / 2)])
        n = len(idx)
        return med * n / (n + SHRINK_K), n

    def predict(self, r: dict, at_ym: int | None = None) -> tuple[float, int]:
        """(추정 금액, 가까운 표본 수). at_ym: 어느 시점 값으로 낼지 (기본은 r['ym'])"""
        q = dict(r)
        if at_ym:
            q["ym"] = at_ym
        if self.hedonic:
            base = float(np.array(features(q, self.ref_ym, self.gus)) @ self.w)
        else:
            base = self.base
        adj, n = self._local(q) if self.local else (0.0, 0)
        return math.exp(base + adj) * r["land_area"] * r["land_price"], n


def today_ym() -> int:
    t = date.today()
    return t.year * 100 + t.month


def ym_back(months: int, ref_ym: int) -> int:
    y, m = ref_ym // 100, ref_ym % 100 - months
    while m <= 0:
        y, m = y - 1, m + 12
    return y * 100 + m


TRAIN_MONTHS = 36      # 식을 맞추는 거래 기간
ANCHOR_W = 0.8         # 같은 건물의 지난 거래(시점 보정)를 믿는 비중. 나머지는 식의 값
FOLDS = 10
# 건물이 있는 필지가 '토지'로 신고된 거래(또는 그 반대)도 그 필지의 지난 거래로 쓸지 (2026-12-08 추가, 대표 확인 전까지 플래그).
# 끄려면 환경변수 OFFICE_EST_CROSS_ANCHOR=0 으로 build_stats 를 다시 돌린다 → 같은 종류의 지난 거래만 쓴다
CROSS_KIND_ANCHOR = os.environ.get("OFFICE_EST_CROSS_ANCHOR", "1") != "0"


def last_deals(rows: list[dict]) -> tuple[dict, dict]:
    """(같은 종류의 가장 최근 거래 {(건물, 토지 여부): 거래}, 종류를 가리지 않은 가장 최근 거래 {건물: 거래})"""
    same: dict[tuple[int, bool], dict] = {}
    anyk: dict[int, dict] = {}
    for r in sorted(rows, key=lambda r: (r["ym"], r["id"])):
        same[(r["bid"], r["kind"] == "land")] = r
        anyk[r["bid"]] = r
    return same, anyk


CROSS_KINDS = ("nls", "office", "mixed")   # 토지 신고 거래를 지난 거래로 쓰는 건물 종류 (2026-12-08 대표 결정: 그 밖의 건물은 쓰지 않는다)
SHARE_AREA_MIN = 0.9                       # 토지 거래면적이 필지 면적의 90% 미만이면 지분 거래로 보고 쓰지 않는다


def pick_prev(same: dict, anyk: dict, bid: int, kind: str, cross: bool | None = None) -> dict | None:
    """이 건물의 추정가에 쓸 지난 거래. 기본은 같은 종류의 가장 최근 거래.
    플래그가 켜져 있으면 근린생활·업무·상가주택 건물에 한해, 더 최근의 토지 신고 거래(지분 아님)를 쓴다"""
    cross = CROSS_KIND_ANCHOR if cross is None else cross
    own = same.get((bid, kind == "land"))
    if not cross or kind not in CROSS_KINDS:
        return own
    other = anyk.get(bid)
    if other is None or other is own or other["kind"] != "land":
        return own
    if not other.get("d_la") or other["d_la"] / other["land_area"] < SHARE_AREA_MIN:
        return own
    return other


def load_rows(con, ref_ym: int | None = None, *, market_only: bool = True) -> list[dict]:
    """추정가에 쓰는 거래: 일반건물 통매매 + 토지, 지분·해제 제외, 필지를 찾았고 공시지가가 있는 것.
    market_only: 공시지가 × 대지면적의 80% 에 못 미치는 거래(시세 거래로 보기 어렵다)를 뺀다"""
    since = ym_back(TRAIN_MONTHS, ref_ym or today_ym())
    out = []
    for r in con.execute(f"""
        SELECT d.id, d.src, d.building_id bid, d.amount, d.deal_ym ym, d.land_area d_la, d.bld_area d_ba, d.build_year d_by,
               b.gu_code gu, b.dong_code dong, b.kind, b.land_area, b.total_area, b.zoning, b.floors_up floors,
               b.approved_date, b.road_class, b.lat, b.lng, b.land_price
          FROM deal d JOIN building b ON b.id=d.building_id
         WHERE d.is_share=0 AND d.cancelled=0 AND d.amount>0 AND d.deal_ym>={since}
           AND (d.src='land' OR d.bld_type='일반')
           AND b.land_area>0 AND b.land_price>0"""):
        r = dict(r)
        # 신고한 대지면적이 필지 면적과 10% 넘게 다르면 여러 필지를 묶은 거래이거나 일부 거래라 뺀다
        if r["d_la"] and abs(r["d_la"] / r["land_area"] - 1) > 0.10:
            continue
        if market_only and r["amount"] < MIN_RATIO * r["land_area"] * r["land_price"]:
            continue
        if r["src"] == "land":
            r["kind"], r["total_area"], r["year"] = "land", None, None
        else:
            r["total_area"] = r["total_area"] or r["d_ba"]
            r["year"] = int(r["approved_date"][:4]) if r["approved_date"] else r["d_by"]
        out.append(r)
    return out


def segment(r: dict) -> str:
    """오차를 따로 재는 묶음"""
    if r["kind"] == "land":
        return "land_small" if r["land_area"] < SMALL_LAND_M2 else "land"
    return "bld"


def anchored(m: Model, r_now: dict, prev: dict) -> float:
    """같은 건물의 지난 거래 금액에 그 뒤 시세 변화(식이 본 시점 차이)를 반영하고, 식의 값과 섞는다"""
    p_now, _ = m.predict(r_now)
    p_then, _ = m.predict(r_now, at_ym=prev["ym"])
    anchor = prev["amount"] * p_now / p_then
    return math.exp(ANCHOR_W * math.log(anchor) + (1 - ANCHOR_W) * math.log(p_now))


def backtest(rows: list[dict], ref_ym: int, seed: int = 7) -> dict:
    """가려 놓고 맞혀 보기. 건물 단위 10묶음으로 나눠 한 묶음씩 가린다.
    돌려주는 값: {묶음: (중앙값 오차, 건수)} 와 거래별 결과
      · bld / land / land_small : 주변 거래만으로 맞힌 최근 12개월 거래
      · bld_prev / land_prev    : 같은 건물의 앞선 거래를 알고 다음 거래를 맞힌 것 (금액이 같은 쌍은 다시 신고한 것일 수 있어 뺀다)
    """
    import random
    bids = sorted({r["bid"] for r in rows})
    random.Random(seed).shuffle(bids)
    fold_of = {b: i % FOLDS for i, b in enumerate(bids)}
    test_since = ym_back(12, ref_ym)
    by_b: dict[int, list[dict]] = {}
    for r in rows:
        by_b.setdefault(r["bid"], []).append(r)
    errs: dict[str, list[float]] = {}
    detail = []
    for f in range(FOLDS):
        m = Model([r for r in rows if fold_of[r["bid"]] != f], ref_ym)
        for b, v in by_b.items():
            if fold_of[b] != f:
                continue
            v = sorted(v, key=lambda r: (r["ym"], r["id"]))
            for t in v:
                if t["ym"] >= test_since:
                    p, n = m.predict(t)
                    e = abs(p - t["amount"]) / t["amount"]
                    errs.setdefault(segment(t), []).append(e)
                    detail.append((t, p, e, n))
            for a, c in zip(v, v[1:]):
                if c["ym"] <= a["ym"] or a["src"] != c["src"] or a["amount"] == c["amount"]:
                    continue
                e = abs(anchored(m, c, a) - c["amount"]) / c["amount"]
                errs.setdefault("land_prev" if c["kind"] == "land" else "bld_prev", []).append(e)
    summary = {k: (float(np.median(v)), len(v)) for k, v in errs.items()}
    return {"summary": summary, "detail": detail}
