# -*- coding: utf-8 -*-
"""금융 지점 대조 (기획서 13-5 완료 기준) — 우리 API 결과를 카카오 키워드 검색 원본과 맞춰 본다

  python -m scripts.office.check_finance [http://localhost:3100]

  강남역, 여의도역 반경 500m. 카카오 원본에서 이름에 '증권' 또는 '저축은행'이 들어가고 카테고리가 금융인 곳
  (ATM·무인 등 사전의 제외어 제외) 중 우리 결과에 없는 곳을 '빠짐'으로 센다. 0곳이어야 통과
"""
from __future__ import annotations

import json
import math
import sys
import urllib.parse
import urllib.request

from ._common import ROOT, env_key

sys.stdout.reconfigure(encoding="utf-8")
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3100"
PLACES = {"강남역": (37.4979, 127.0276), "여의도역": (37.5216, 126.9243)}
DICT = json.loads((ROOT / "app/office/_data/finance-dictionary.json").read_text(encoding="utf-8"))


def kakao(key: str, q: str, lat: float, lng: float, rect: str | None = None) -> list[dict]:
    out = []
    for page in (1, 2, 3):
        params = {"query": q, "size": 15, "page": page}
        params.update({"rect": rect} if rect else {"x": lng, "y": lat, "radius": 500})
        req = urllib.request.Request("https://dapi.kakao.com/v2/local/search/keyword.json?" + urllib.parse.urlencode(params),
                                     headers={"Authorization": f"KakaoAK {key}"})
        d = json.loads(urllib.request.urlopen(req, timeout=20).read())
        out += d["documents"]
        if d["meta"]["is_end"]:
            break
    return out


def dist(a, b) -> float:
    return math.hypot((a[0] - b[0]) * 111_000, (a[1] - b[1]) * 111_000 * math.cos(math.radians(a[0])))


def main() -> None:
    key = env_key("KAKAO_REST_API_KEY")
    bad = 0
    for name, (lat, lng) in PLACES.items():
        ours = json.loads(urllib.request.urlopen(f"{BASE}/api/office/finance-branches?lat={lat:.4f}&lng={lng:.4f}", timeout=60).read())
        ids = {b["id"] for b in ours["branches"]}
        print(f"== {name}  은행 {ours['counts']['bank']} · 증권사 {ours['counts']['securities']} · 저축은행 {ours['counts']['savings']} · 상호금융 {ours['counts']['coop']}"
              f"  (복합 {sum(1 for b in ours['branches'] if b.get('composite'))})")
        dl, dn = 500 / 111_000, 500 / (111_000 * math.cos(math.radians(lat)))
        rects = []
        n = 4   # 대조는 우리 코드와 다른 방법으로: 반경을 16칸으로 나눠 모두 본다
        for i in range(n):
            for j in range(n):
                x1, y1 = lng - dn + i * 2 * dn / n, lat - dl + j * 2 * dl / n
                rects.append(f"{x1:.6f},{y1:.6f},{x1 + 2 * dn / n:.6f},{y1 + 2 * dl / n:.6f}")
        for q, word in (("증권", "증권"), ("저축은행", "저축은행")):
            raw = {d["id"]: d for d in kakao(key, q, lat, lng)}
            for r in rects:   # 45건 상한을 넘을 수 있어 네 구역도 본다
                raw.update({d["id"]: d for d in kakao(key, q, lat, lng, r)})
            want = [d for d in raw.values() if word in d["place_name"] and "금융" in d.get("category_name", "")
                    and not any(w in d["place_name"] for w in DICT["exclude"])
                    and dist((lat, lng), (float(d["y"]), float(d["x"]))) <= 500]
            miss = [d for d in want if d["id"] not in ids]
            bad += len(miss)
            print(f"   카카오 '{q}' 원본 {len(want)}곳 중 빠짐 {len(miss)}곳" + (": " + ", ".join(d["place_name"] for d in miss[:8]) if miss else ""))
    print("통과" if not bad else f"빠짐 {bad}곳")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
