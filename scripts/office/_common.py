# -*- coding: utf-8 -*-
"""오피스/건물 수집기 공통 — 경로, 키, 원본 응답 캐시, DB 스키마.

기존 방식 그대로:
  · HTTP 는 scripts/redev/_api.py 의 fetch (재시도·쿼터 예외·일일 호출 수 기록)
  · 호출 한도가 있는 공공 API 응답은 원본 그대로 저장해 두고 다시 쓴다 (raw.db)
  · 결과는 로컬 SQLite 파일. 런타임(Next API)은 office.db 를 읽기 전용으로 연다

키 값은 어디에도 출력하지 않는다.
"""
from __future__ import annotations

import json
import os
import sqlite3
import sys
import time
import urllib.parse
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from scripts.redev._api import QuotaExceeded, fetch  # noqa: E402  (기존 공통 모듈)

DATA = ROOT / "data" / "office"
OFFICE_DB = DATA / "office.db"
RAW_DB = DATA / "raw.db"

M2_PER_PY = 3.3058  # 1평 = 3.3058㎡ (기획서 4-3)

# 서울 25개 구 (법정동 코드 앞 5자리)
SEOUL_GU = {
    "11110": "종로구", "11140": "중구", "11170": "용산구", "11200": "성동구", "11215": "광진구",
    "11230": "동대문구", "11260": "중랑구", "11290": "성북구", "11305": "강북구", "11320": "도봉구",
    "11350": "노원구", "11380": "은평구", "11410": "서대문구", "11440": "마포구", "11470": "양천구",
    "11500": "강서구", "11530": "구로구", "11545": "금천구", "11560": "영등포구", "11590": "동작구",
    "11620": "관악구", "11650": "서초구", "11680": "강남구", "11710": "송파구", "11740": "강동구",
}

RTMS_BASE = "https://apis.data.go.kr/1613000"
HUB = f"{RTMS_BASE}/BldRgstHubService"
VWORLD = "https://api.vworld.kr"
VWORLD_REFERER = "http://localhost:3000"


def env_key(name: str) -> str:
    """환경변수 우선, 없으면 .env.local (scripts/redev/ingest_trades.py 와 같은 규칙)"""
    v = os.environ.get(name, "")
    if not v:
        envf = ROOT / ".env.local"
        if envf.exists():
            for line in envf.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, val = line.split("=", 1)
                    if k.strip() == name:
                        v = val.strip().strip('"').strip("'")
                        break
    if not v:
        raise SystemExit(f"{name} 가 없어요. docs/office-building/01_env_mapping.md 를 보세요")
    return v


def portal_key(name: str) -> str:
    """공공데이터포털 키는 이미 URL 인코딩돼 있을 수 있다. 이중 인코딩하지 않는다"""
    v = env_key(name)
    return v if "%" in v else urllib.parse.quote(v, safe="")


# ── 원본 응답 캐시 ─────────────────────────────────────────────────────
def raw_db() -> sqlite3.Connection:
    DATA.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(RAW_DB, timeout=120)
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("""CREATE TABLE IF NOT EXISTS raw(
        api TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL, fetched_at TEXT NOT NULL,
        PRIMARY KEY(api, key))""")
    return con


_last_call: dict[str, float] = {}
MIN_GAP = {"bldrgst": 0.35, "rtms": 0.25, "vworld": 0.12}

# 하루 한도와 쓸 몫 (2026-12-07 대표 지시: API 는 하루 한도의 70% 까지만, 나머지는 다음 날로)
#  · bldrgst 1만 건: 2026-12-07 실제로 10,207건째에 막혀 확인
#  · rtms(상업업무용 매매) 1만 건, rtms_land(토지 매매) 1천 건: 공공데이터포털 각 API 안내 페이지의
#    '신청가능 트래픽 개발계정' 값 (2026-12-08 확인). API 마다 따로 센다
#  · vworld: 공식 한도를 확인하지 못했다. 2026-12-08 대표 지시대로 쓰던 값(4만)의 절반으로 둔다.
#    (2026-12-08 하루 28,000건까지는 막히지 않았다)
DAILY_LIMIT = {"bldrgst": 10_000, "rtms": 10_000, "rtms_land": 1_000, "vworld": 20_000}
BUDGET_SHARE = 0.7


class BudgetReached(QuotaExceeded):
    """오늘 쓸 몫(한도의 70%)을 다 썼다. 남은 일은 다음 실행에서 이어진다"""


def _count_call(con: sqlite3.Connection, quota: str) -> None:
    """오늘 이 API 를 몇 번 불렀는지 raw.db 에 센다 (여러 프로세스가 같이 써도 틀어지지 않게 SQL 로 더한다).
    몫을 넘으면 부르기 전에 멈춘다"""
    if quota not in DAILY_LIMIT:
        return
    day = datetime.now().date().isoformat()
    con.execute("CREATE TABLE IF NOT EXISTS call_count(day TEXT, api TEXT, n INTEGER, PRIMARY KEY(day, api))")
    row = con.execute("SELECT n FROM call_count WHERE day=? AND api=?", (day, quota)).fetchone()
    budget = int(DAILY_LIMIT[quota] * BUDGET_SHARE)
    if row and row[0] >= budget:
        raise BudgetReached(f"{quota} 오늘 쓸 몫 {budget:,}건(한도의 {BUDGET_SHARE:.0%})을 다 썼어요")
    con.execute("INSERT INTO call_count VALUES(?,?,1) ON CONFLICT(day, api) DO UPDATE SET n=n+1", (day, quota))
    con.commit()


def calls_today(quota: str) -> int:
    con = raw_db()
    con.execute("CREATE TABLE IF NOT EXISTS call_count(day TEXT, api TEXT, n INTEGER, PRIMARY KEY(day, api))")
    r = con.execute("SELECT n FROM call_count WHERE day=? AND api=?",
                    (datetime.now().date().isoformat(), quota)).fetchone()
    return r[0] if r else 0


def cached(con: sqlite3.Connection, api: str, key: str, url: str, *, quota: str,
           referer: str = "", max_age_days: float | None = None, ok=None) -> tuple[str | None, str]:
    """(본문, 실패사유). 캐시에 있으면 호출하지 않는다.

    ok(body) 가 False 면 저장하지 않고 실패로 돌려준다 — 오류 응답을 캐시에 남기지 않으려고.
    """
    row = con.execute("SELECT body, fetched_at FROM raw WHERE api=? AND key=?", (api, key)).fetchone()
    if row:
        if max_age_days is None:
            return row[0], ""
        age = (datetime.now() - datetime.fromisoformat(row[1])).total_seconds() / 86400
        if age <= max_age_days:
            return row[0], ""
    _count_call(con, quota)
    gap = MIN_GAP.get(quota, 0.2)
    wait = _last_call.get(quota, 0) + gap - time.time()
    if wait > 0:
        time.sleep(wait)
    body, err = fetch(url, quota, referer=referer)
    _last_call[quota] = time.time()
    if err:
        return None, err
    if ok is not None and not ok(body):
        return None, "오류 응답: " + body[:80].replace("\n", " ")
    con.execute("INSERT OR REPLACE INTO raw VALUES(?,?,?,?)",
                (api, key, body, datetime.now().isoformat(timespec="seconds")))
    con.commit()
    return body, ""


# ── 결과 DB ───────────────────────────────────────────────────────────
DDL = """
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);

-- 실거래 한 건이 한 행. 금액은 원 단위 정수
CREATE TABLE IF NOT EXISTS deal(
  id INTEGER PRIMARY KEY,
  src TEXT NOT NULL,                -- nrg(상업업무용) | land(토지)
  src_key TEXT NOT NULL UNIQUE,     -- 신고 원본 키 (원본 필드 해시 + 같은 행 순번)
  building_id INTEGER,              -- 필지를 찾은 거래만
  match_note TEXT,                  -- matched | no_candidate | ambiguous | skipped:<사유>
  gu_code TEXT NOT NULL, dong_code TEXT, dong_name TEXT NOT NULL,
  jibun_mask TEXT,                  -- 원본 지번 (일반건물·토지는 가려져 있다)
  bld_type TEXT,                    -- 일반 | 집합 (nrg 만)
  use_name TEXT,                    -- 건물 용도 또는 지목
  land_use TEXT,                    -- 용도지역
  deal_ym INTEGER NOT NULL, deal_date TEXT NOT NULL,
  amount INTEGER NOT NULL,
  land_area REAL, bld_area REAL, build_year INTEGER, floor TEXT,
  deal_kind TEXT,                   -- 중개거래 | 직거래
  is_share INTEGER NOT NULL DEFAULT 0,
  cancelled INTEGER NOT NULL DEFAULT 0, cancel_date TEXT,
  land_ppy INTEGER                  -- 대지 평당가(원/평) = 금액 ÷ (대지면적㎡ ÷ 3.3058)
);
CREATE INDEX IF NOT EXISTS deal_building ON deal(building_id, deal_date);
CREATE INDEX IF NOT EXISTS deal_area ON deal(dong_code, deal_ym);
CREATE INDEX IF NOT EXISTS deal_gu ON deal(gu_code, deal_ym);

-- 건물 한 동(또는 토지 한 필지)이 한 행
CREATE TABLE IF NOT EXISTS building(
  id INTEGER PRIMARY KEY,
  pnu TEXT NOT NULL UNIQUE,
  jibun TEXT NOT NULL,              -- '역삼동 818-12'
  jibun_addr TEXT NOT NULL, road_addr TEXT, name TEXT,
  gu_code TEXT NOT NULL, dong_code TEXT NOT NULL, dong_name TEXT NOT NULL,
  kind TEXT NOT NULL,               -- nls(근린생활) | office(업무) | mixed(상가주택) | land(토지) | other
  land_area REAL, total_area REAL,
  zoning TEXT, main_use TEXT,
  floors_up INTEGER, floors_down INTEGER,
  approved_date TEXT,               -- 사용승인일 YYYY-MM-DD
  bcr REAL, far REAL, far_limit REAL,
  parking INTEGER, elevators INTEGER,
  road_side TEXT,                   -- 토지특성 도로접면 원문
  road_class TEXT,                  -- main(대로변) | back(이면도로)
  violation INTEGER,                -- 위반건축물 (출처 없음: NULL)
  lat REAL NOT NULL, lng REAL NOT NULL,
  polygon TEXT,                     -- [[lng,lat],...] 필지 도형
  photo_url TEXT, photo_date TEXT,
  land_price INTEGER,               -- 개별공시지가(원/㎡)
  -- 지도 핀 조회용으로 미리 계산해 둔 값
  last_deal_amount INTEGER, last_deal_ym INTEGER, last_deal_date TEXT, last_deal_ppy INTEGER,
  has_rent INTEGER NOT NULL DEFAULT 0,
  reg INTEGER NOT NULL DEFAULT 0,   -- 1 = 대장 기준으로 핀을 찍는 건물 (build_registry). 거래가 없어도 남긴다
  light INTEGER NOT NULL DEFAULT 0, -- 1 = 대장과 필지 도형만으로 만든 행 (토지특성·층 없음)
  fa_b REAL, fa_1 REAL, fa_2 REAL, fa_3 REAL   -- 가벼운 행의 층 구간 면적 합계(㎡): 지하 / 1층 / 2층 / 3층 이상
);
CREATE INDEX IF NOT EXISTS building_dong ON building(dong_code);
CREATE VIRTUAL TABLE IF NOT EXISTS building_rtree USING rtree(id, min_lng, max_lng, min_lat, max_lat);

-- 건축물대장 층별개요 (층 면적은 임대 수입 계산에 쓴다)
CREATE TABLE IF NOT EXISTS building_floor(
  building_id INTEGER NOT NULL, floor_gb TEXT NOT NULL, floor_no INTEGER NOT NULL,
  floor_label TEXT, area REAL, use_name TEXT);
CREATE INDEX IF NOT EXISTS building_floor_b ON building_floor(building_id);

-- 현장조사 한 건이 한 행 (지금은 비어 있다. 11장 7번)
CREATE TABLE IF NOT EXISTS rent_survey(
  id INTEGER PRIMARY KEY, building_id INTEGER NOT NULL,
  floor_band TEXT NOT NULL,         -- B(지하) | 1 | 2 | 3+
  area REAL, deposit INTEGER, rent INTEGER, fee INTEGER,
  rent_ppy INTEGER,                 -- 평당 월세(원)
  basis TEXT NOT NULL,              -- contract(실계약) | asking(호가)
  survey_date TEXT NOT NULL,
  method TEXT,                      -- 현장 방문 | 중개사 확인 | 임차인 확인
  contract_ym TEXT);
CREATE INDEX IF NOT EXISTS rent_survey_b ON rent_survey(building_id, survey_date);

CREATE TABLE IF NOT EXISTS building_estimate(
  building_id INTEGER PRIMARY KEY, estimate INTEGER, low INTEGER, high INTEGER,
  land_part INTEGER, bld_part INTEGER, base_date TEXT, error_rate REAL, sample_n INTEGER);

CREATE TABLE IF NOT EXISTS area_stat(
  code TEXT PRIMARY KEY, level TEXT NOT NULL,   -- gu | dong
  name TEXT NOT NULL, gu_code TEXT NOT NULL,
  lat REAL, lng REAL,
  land_ppy INTEGER, deal_n INTEGER NOT NULL DEFAULT 0,
  rent1f_ppy INTEGER, survey_n INTEGER NOT NULL DEFAULT 0,
  vacancy REAL, vacancy_quarter TEXT,
  polygon TEXT,                                 -- 동 경계 [[lng,lat],...] (좌표 → 동 판정, 서울 밖 판정)
  base_date TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS building_tenant(
  building_id INTEGER NOT NULL, floor TEXT, category TEXT, name TEXT);
"""


def office_db() -> sqlite3.Connection:
    DATA.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(OFFICE_DB, timeout=120)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    con.executescript(DDL)
    return con


def set_meta(con: sqlite3.Connection, key: str, value) -> None:
    con.execute("INSERT OR REPLACE INTO meta VALUES(?,?)", (key, json.dumps(value, ensure_ascii=False)))


def num(v) -> float | None:
    s = str(v if v is not None else "").replace(",", "").strip()
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def log(*a) -> None:
    print(*a, flush=True)


__all__ = ["ROOT", "DATA", "OFFICE_DB", "RAW_DB", "M2_PER_PY", "SEOUL_GU", "RTMS_BASE", "HUB", "VWORLD",
           "VWORLD_REFERER", "env_key", "portal_key", "raw_db", "cached", "office_db", "set_meta", "num",
           "log", "QuotaExceeded", "BudgetReached", "calls_today", "DAILY_LIMIT", "BUDGET_SHARE"]
