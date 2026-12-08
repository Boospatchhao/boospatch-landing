# -*- coding: utf-8 -*-
"""배포 주소(미리보기 등)의 응답 시간 재기 — 읽기 요청만 보낸다

  python -m scripts.office.deploy.measure https://<미리보기 주소>
  python -m scripts.office.deploy.measure http://localhost:3101 --rounds 3

  1) 첫 요청: 배포 직후(서버가 새로 뜬 직후) 바로 돌리면 켠 직후 값이 된다. 핀, 건물 상세, 주변 상권 한 번씩
  2) 켠 직후 동시 20개: 1) 대신 --burst-first 를 주면 첫 요청부터 핀 20개를 한꺼번에 보낸다 (배포마다 한 번만 잴 수 있다)
  3) 동시 20개: 핀, 건물 상세, 주변 상권 묶음을 --rounds 번씩 (매번 다른 주소라 캐시에 안 걸린다). 중앙값과 최대

기준: 핀 표시 1초, 건물 상세 첫 화면 2초, 주변 상권 동시 20개 최대 1초.
화면에 그려지는 시간(지도 이동 후 핀 표시, 상세 첫 화면)은 perf_browser.mjs 로 잰다.
"""
from __future__ import annotations

import argparse
import os
import random
import sqlite3
import statistics
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from .._common import DATA

sys.stdout.reconfigure(encoding="utf-8")

# 미리보기 주소에 Vercel 로그인 보호가 걸려 있으면 요청이 로그인 화면으로 넘어간다(302).
# 대표가 Vercel 에서 만든 자동화용 우회 값을 환경변수 VERCEL_AUTOMATION_BYPASS_SECRET 로 주면 머리말에 붙여 보낸다. 값은 출력하지 않는다
HEADERS = {"User-Agent": "office-measure"}
if os.environ.get("VERCEL_AUTOMATION_BYPASS_SECRET"):
    HEADERS["x-vercel-protection-bypass"] = os.environ["VERCEL_AUTOMATION_BYPASS_SECRET"]


class _NoRedirect(urllib.request.HTTPRedirectHandler):   # 로그인 화면으로 넘어간 것을 성공(200)으로 세지 않는다
    def redirect_request(self, *a, **k):
        return None


urllib.request.install_opener(urllib.request.build_opener(_NoRedirect))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("base")
    ap.add_argument("--rounds", type=int, default=3)
    ap.add_argument("--burst-first", action="store_true")
    ap.add_argument("--seed", type=int, default=int(time.time()) % 100000, help="건물·위치를 고르는 값 (같은 주소를 다시 부르면 캐시에 걸린다)")
    a = ap.parse_args()
    base = a.base.rstrip("/")
    con = sqlite3.connect(f"file:{(DATA / 'office.db').as_posix()}?mode=ro", uri=True)
    rnd = random.Random(a.seed)
    ids = [r[0] for r in con.execute("select id from building where kind<>'other' and last_deal_amount is not null")]
    pts = [(r[0], r[1]) for r in con.execute("select lat,lng from building where kind<>'other'")]
    rnd.shuffle(ids); rnd.shuffle(pts)
    pin = lambda p: f"/api/office/buildings/pins?bbox={p[1] - 0.005:.5f},{p[0] - 0.003:.5f},{p[1] + 0.005:.5f},{p[0] + 0.003:.5f}"

    def get(path: str) -> tuple[int, float, str]:
        t = time.time()
        try:
            with urllib.request.urlopen(urllib.request.Request(base + path, headers=HEADERS), timeout=60) as r:
                r.read()
                return r.status, time.time() - t, r.headers.get("x-vercel-cache", "")
        except Exception as e:   # 실패도 시간과 함께 센다
            return getattr(e, "code", 0), time.time() - t, ""

    def batch(label: str, paths: list[str]) -> None:
        with ThreadPoolExecutor(len(paths)) as ex:
            res = list(ex.map(get, paths))
        ts = [r[1] for r in res]
        hit = sum(1 for r in res if r[2] == "HIT")
        print(f"  {label}: 중앙값 {statistics.median(ts):.2f}초 · 최대 {max(ts):.2f}초 · 실패 {sum(1 for r in res if r[0] != 200)}" + (f" · 캐시에서 온 것 {hit}" if hit else ""))

    k = 0
    if a.burst_first:
        print("첫 요청으로 핀 20개 동시")
        batch("핀 20개", [pin(p) for p in pts[:20]]); k = 20
    else:
        print("첫 요청 (한 번씩)")
        for label, path in (("핀", pin(pts[0])), ("건물 상세", f"/api/office/buildings/{ids[0]}"), ("주변 상권", f"/api/office/buildings/{ids[0]}/area")):
            s, t, _ = get(path)
            print(f"  {label}: {t:.2f}초 (응답 {s})")
        k = 1
    print(f"동시 20개 × {a.rounds}번")
    for i in range(a.rounds):
        j = k + i * 20
        batch(f"{i + 1}번째 핀", [pin(p) for p in pts[j:j + 20]])
        batch(f"{i + 1}번째 건물 상세", [f"/api/office/buildings/{x}" for x in ids[j:j + 20]])
        batch(f"{i + 1}번째 주변 상권", [f"/api/office/buildings/{x}/area" for x in ids[j + 400:j + 420]])
        time.sleep(1)
    print(f"고른 값 --seed {a.seed}")


if __name__ == "__main__":
    main()
