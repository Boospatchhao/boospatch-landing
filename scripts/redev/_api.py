# -*- coding: utf-8 -*-
"""외부 API 호출 공통 — 실패를 빈 결과로 삼키지 않는다 + 쿼터 사용량 기록

왜 있나
  수집기마다 `except Exception: return []` 를 두고 있었다. 그러면 호출이 실패한
  것과 데이터가 정말 없는 것이 같은 빈 배열이 된다. 실제로 이것 때문에 k 리포트가
  통째로 못 쓰게 됐다 — 건축HUB 일일 요청제한(429)을 넘긴 뒤 표제부·전유부가 전부
  실패했는데 '건물 0건' 으로 기록되어, 620세대 아파트가 대장 10 으로 잡히고
  k=62 라는 가짜 이상치가 나왔다. 원인은 리포트 어디에도 남지 않았다.

무엇을 하나
  1. HTTP 오류를 유형으로 구분한다 — 쿼터 초과는 계속 두들겨도 소용없으니
     QuotaExceeded 로 올려서 배치를 멈추게 한다.
  2. 일시 오류는 재시도하고, 끝내 실패하면 **사유 문자열**을 함께 돌려준다.
     호출부는 (값, 실패사유) 를 받아 '없음' 과 '못 받음' 을 구분해 기록한다.
  3. 호출 수를 날짜·API 별로 남긴다(api_usage.json). 대량 배치 전에 잔여량을
     가늠할 수 있어야 오늘 같은 사고를 미리 피한다.

사용:
    from ._api import fetch_json, QuotaExceeded, usage_report
    data, err = fetch_json(url, api="bldrgst")
    if err: ...        # 실패다. 빈 결과와 구분해서 기록하라
"""
from __future__ import annotations

import json
import time
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
USAGE = HERE / "api_usage.json"

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36"}

# 공공데이터포털이 쿼터 초과에 쓰는 문구들
QUOTA_MARKERS = (
    "LIMITED_NUMBER_OF_SERVICE_REQUESTS",
    "요청제한",
    "SERVICE_ACCESS_DENIED",
)

# 참고용 일일 한도. 정확한 값은 포털 마이페이지 기준이며 여기 값은 경고용이다
DAILY_LIMIT_HINT = {
    "bldrgst": 10_000,
    "rtms": 10_000,
    "vworld": 40_000,
}


class QuotaExceeded(RuntimeError):
    """일일 요청제한 초과. 재시도해도 소용없다 — 배치를 멈춰야 한다"""


def _bump(api: str, n: int = 1) -> None:
    """오늘 호출 수를 센다. 실패해도 수집을 막지 않는다"""
    try:
        doc = json.loads(USAGE.read_text(encoding="utf-8")) if USAGE.exists() else {}
    except Exception:
        doc = {}
    day = doc.setdefault(date.today().isoformat(), {})
    day[api] = day.get(api, 0) + n
    try:
        USAGE.write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    except Exception:
        pass


def fetch(url: str, api: str, referer: str = "", timeout: int = 40,
          tries: int = 3) -> tuple[str | None, str]:
    """(본문, 실패사유). 성공이면 사유는 빈 문자열."""
    last = ""
    for attempt in range(tries):
        _bump(api)
        req = urllib.request.Request(
            url, headers={**UA, **({"Referer": referer} if referer else {})})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read().decode("utf-8", "replace"), ""
        except urllib.error.HTTPError as e:
            body = ""
            try:
                body = e.read().decode("utf-8", "replace")
            except Exception:
                pass
            if any(m in body for m in QUOTA_MARKERS):
                raise QuotaExceeded(f"{api} 일일 요청제한 초과")
            last = f"HTTP{e.code}"
            # 4xx 는 재시도해도 같다. 429 만 잠깐 쉬고 다시 본다
            if e.code != 429 and 400 <= e.code < 500:
                break
        except Exception as e:
            last = type(e).__name__
        if attempt < tries - 1:
            time.sleep(1.5 * (attempt + 1))
    return None, last or "실패"


def fetch_json(url: str, api: str, referer: str = "", timeout: int = 40,
               tries: int = 3) -> tuple[dict | list | None, str]:
    body, err = fetch(url, api, referer, timeout, tries)
    if err:
        return None, err
    try:
        return json.loads(body), ""
    except Exception:
        return None, "JSON 파싱 실패"


def usage_report(days: int = 7) -> str:
    if not USAGE.exists():
        return "기록 없음"
    doc = json.loads(USAGE.read_text(encoding="utf-8"))
    lines = []
    for day in sorted(doc)[-days:]:
        parts = []
        for api, n in sorted(doc[day].items(), key=lambda x: -x[1]):
            hint = DAILY_LIMIT_HINT.get(api)
            parts.append(f"{api} {n:,}" + (f"/{hint:,}" if hint else ""))
        lines.append(f"  {day}  " + " · ".join(parts))
    return "\n".join(lines)


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(encoding="utf-8")
    print("API 호출 사용량 (최근 7일)")
    print(usage_report())
