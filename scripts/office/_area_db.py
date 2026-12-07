# -*- coding: utf-8 -*-
"""주변 상권·입지 분석(기획서 12장) 공통 — 테이블, 서울 열린데이터광장 호출, 좌표 변환.

공공 통계는 정해진 주기로 받아 office.db 에 쌓고, 화면은 우리 API 만 부른다.
수집은 다시 돌려도 중복이 생기지 않는다 (기간 단위로 지우고 다시 넣거나, 이미 받은 기간은 건너뛴다).
마지막 수집 시각과 건수는 area_ingest_log 에 남긴다 — 원본 건수(list_total_count)와 대조한다.
"""
from __future__ import annotations

import json
import math
import sqlite3
import time
import urllib.parse
from datetime import datetime

from ._common import env_key, log
from scripts.redev._api import fetch

SEOUL_API = "http://openapi.seoul.go.kr:8088"
PAGE = 1000

DDL = """
CREATE TABLE IF NOT EXISTS area_ingest_log(
  dataset TEXT NOT NULL, period TEXT NOT NULL, rows INTEGER NOT NULL, source_total INTEGER,
  fetched_at TEXT NOT NULL, PRIMARY KEY(dataset, period));

-- 상권. OpenAPI 는 도형을 주지 않고 중심 좌표와 면적만 준다. 반지름은 면적이 같은 원으로 잡는다
CREATE TABLE IF NOT EXISTS trade_area(
  code TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT, lat REAL NOT NULL, lng REAL NOT NULL,
  area_m2 REAL, radius_m REAL, gu_code TEXT, adong_code TEXT, adong_name TEXT);
CREATE TABLE IF NOT EXISTS trade_area_store(
  code TEXT NOT NULL, quarter TEXT NOT NULL, ind_code TEXT NOT NULL, ind_name TEXT,
  stores INTEGER, open_n INTEGER, close_n INTEGER, PRIMARY KEY(code, quarter, ind_code));
CREATE TABLE IF NOT EXISTS trade_area_sales(
  code TEXT NOT NULL, quarter TEXT NOT NULL, ind_code TEXT NOT NULL, ind_name TEXT,
  amount INTEGER, cnt INTEGER, weekday INTEGER, weekend INTEGER,
  t00 INTEGER, t06 INTEGER, t11 INTEGER, t14 INTEGER, t17 INTEGER, t21 INTEGER,
  male INTEGER, female INTEGER, a10 INTEGER, a20 INTEGER, a30 INTEGER, a40 INTEGER, a50 INTEGER, a60 INTEGER,
  PRIMARY KEY(code, quarter, ind_code));
CREATE TABLE IF NOT EXISTS trade_area_pop(
  code TEXT NOT NULL, quarter TEXT NOT NULL,
  flpop INTEGER, flpop_json TEXT,          -- 길단위 유동인구 (분기 합계, 시간대·요일·성별·연령대)
  workers INTEGER, workers_json TEXT,      -- 직장인구 (성별·연령대)
  income INTEGER,                          -- 월평균 소득 (원본에 없으면 NULL)
  change_ix TEXT, change_name TEXT,        -- 상권변화지표
  PRIMARY KEY(code, quarter));

-- 생활인구는 주(월요일 날짜) 단위로 합계를 쌓는다. 화면은 최근 4주만 본다 (기획서 12-4 '최근 1개월').
-- 격자(250m)는 OpenAPI 가 하루 치(4일 전)만 줘서, 처음 한 달은 열린데이터광장 zip 으로 채우고 그 뒤로는 매일 API 로 더한다.
CREATE TABLE IF NOT EXISTS living_grid_w(
  cell TEXT NOT NULL, week TEXT NOT NULL, daytype TEXT NOT NULL, hour INTEGER NOT NULL, pop_sum REAL NOT NULL, days INTEGER NOT NULL,
  PRIMARY KEY(cell, week, daytype, hour));
CREATE TABLE IF NOT EXISTS grid_cell(cell TEXT PRIMARY KEY, adong_code TEXT, x INTEGER, y INTEGER);
-- 행정동 단위는 최근 2개월을 준다. 연령대는 항상 여기서 본다(격자는 3명 이하 값이 가려져 있다)
CREATE TABLE IF NOT EXISTS living_dong_w(
  adong_code TEXT NOT NULL, week TEXT NOT NULL, daytype TEXT NOT NULL, hour INTEGER NOT NULL, pop_sum REAL NOT NULL, days INTEGER NOT NULL,
  ages_json TEXT, PRIMARY KEY(adong_code, week, daytype, hour));

CREATE TABLE IF NOT EXISTS subway_station(
  name TEXT PRIMARY KEY, lines TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL);
CREATE TABLE IF NOT EXISTS subway_daily(
  name TEXT NOT NULL, ymd TEXT NOT NULL, ride INTEGER NOT NULL, alight INTEGER NOT NULL, PRIMARY KEY(name, ymd));
CREATE TABLE IF NOT EXISTS subway_hourly(
  name TEXT NOT NULL, ym TEXT NOT NULL, hour INTEGER NOT NULL, ride INTEGER NOT NULL, alight INTEGER NOT NULL,
  PRIMARY KEY(name, ym, hour));
-- 역별 요약 (build_area 가 만든다)
CREATE TABLE IF NOT EXISTS subway_stat(
  name TEXT PRIMARY KEY, period TEXT, daily_avg REAL, weekday_avg REAL, weekend_avg REAL,
  am_ride REAL, am_alight REAL, pm_ride REAL, pm_alight REAL, hourly_ym TEXT,
  monthly_json TEXT, yoy REAL);

-- 건물과 상권, 격자, 행정동, 역의 연결 (건물 좌표로 미리 계산)
CREATE TABLE IF NOT EXISTS building_area_link(
  building_id INTEGER PRIMARY KEY, trade_code TEXT, trade_basis TEXT, trade_dist_m REAL,
  cell TEXT, cells_json TEXT, adong_code TEXT, stations_json TEXT);
-- 서울 전체 대비 백분위 (상위 몇 %)
CREATE TABLE IF NOT EXISTS area_percentile(
  target TEXT NOT NULL, key TEXT NOT NULL, metric TEXT NOT NULL, period TEXT, value REAL, top_pct REAL,
  PRIMARY KEY(target, key, metric));
"""


def ensure(con: sqlite3.Connection) -> None:
    con.executescript(DDL)
    # 예전 구조(기간 구분 없이 계속 더하던 표)는 버리고 주 단위로 다시 받는다
    old = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('living_pop_grid','living_pop_dong')")}
    if old:
        for t in old:
            con.execute(f"DROP TABLE {t}")
        con.execute("DELETE FROM area_ingest_log WHERE dataset IN ('living_grid','living_dong')")
        con.commit()


# ── 생활인구 주 단위 합계 ────────────────────────────────────────────────
LIVING_WEEKS = 4          # 화면이 보는 기간
LIVING_KEEP_WEEKS = 9     # 이보다 오래된 주는 지운다
AGE_GROUPS = {"u20": ("00", "10", "15"), "a20": ("20", "25"), "a30": ("30", "35"), "a40": ("40", "45"),
              "a50": ("50", "55"), "a60": ("60", "65", "70")}


def to_float(v) -> float:
    try:
        return float(v)
    except (TypeError, ValueError):   # '*' = 3명 이하라 가려진 값
        return 0.0


def daytype(ymd: str) -> str:
    from datetime import date as _d
    return "we" if _d(int(ymd[:4]), int(ymd[4:6]), int(ymd[6:])).weekday() >= 5 else "wd"


def week_of(ymd: str) -> str:
    """그 날이 속한 주의 월요일 'YYYYMMDD'"""
    from datetime import date as _d, timedelta as _t
    d = _d(int(ymd[:4]), int(ymd[4:6]), int(ymd[6:]))
    return (d - _t(days=d.weekday())).strftime("%Y%m%d")


def add_grid_day(con: sqlite3.Connection, ymd: str, agg: dict, cells: dict) -> None:
    """하루 치 격자 합계를 더한다. agg[(cell, hour)] = 인구, cells[cell] = 행정동 코드"""
    wk, dt = week_of(ymd), daytype(ymd)
    con.executemany("""INSERT INTO living_grid_w VALUES(?,?,?,?,?,1)
                       ON CONFLICT(cell, week, daytype, hour) DO UPDATE SET pop_sum=pop_sum+excluded.pop_sum, days=days+1""",
                    [(c, wk, dt, h, p) for (c, h), p in agg.items()])
    con.executemany("INSERT OR REPLACE INTO grid_cell VALUES(?,?,?,?)",
                    [(c, d, *cell_xy(c)) for c, d in cells.items()])


def prune_living(con: sqlite3.Connection) -> None:
    for t in ("living_grid_w", "living_dong_w"):
        last = con.execute(f"SELECT MAX(week) FROM {t}").fetchone()[0]
        if last:
            from datetime import date as _d, timedelta as _t
            cut = (_d(int(last[:4]), int(last[4:6]), int(last[6:])) - _t(weeks=LIVING_KEEP_WEEKS)).strftime("%Y%m%d")
            con.execute(f"DELETE FROM {t} WHERE week < ?", (cut,))
    con.commit()


def seoul_rows(service: str, *params: str, start: int = 1, end: int | None = None):
    """서울 열린데이터광장 서비스를 끝까지 읽는다. (rows, total) 를 페이지마다 내놓는다.

    실패는 빈 결과로 삼키지 않는다 — RuntimeError 로 올린다. 자료가 없으면(INFO-200) 아무것도 내놓지 않는다.
    """
    key = env_key("SEOUL_OPENAPI_KEY")
    tail = "".join("/" + urllib.parse.quote(str(p)) for p in params)
    total = None
    while True:
        last = start + PAGE - 1 if end is None else min(start + PAGE - 1, end)
        body, err = fetch(f"{SEOUL_API}/{key}/json/{service}/{start}/{last}{tail}", "seoul", timeout=90, tries=4)
        if err:
            raise RuntimeError(f"{service} {start}: {err}")
        doc = json.loads(body)
        if service not in doc:
            code = (doc.get("RESULT") or {}).get("CODE", "")
            if code == "INFO-200":
                return
            raise RuntimeError(f"{service} {start}: {code} {(doc.get('RESULT') or {}).get('MESSAGE', '')[:60]}")
        total = int(doc[service].get("list_total_count") or 0)
        rows = doc[service].get("row") or []
        yield rows, total
        start += PAGE
        if not rows or start > (total if end is None else min(total, end)):
            return
        time.sleep(0.05)


def logged(con: sqlite3.Connection, dataset: str, period: str) -> bool:
    return con.execute("SELECT 1 FROM area_ingest_log WHERE dataset=? AND period=?", (dataset, period)).fetchone() is not None


def write_log(con: sqlite3.Connection, dataset: str, period: str, rows: int, total: int | None) -> None:
    con.execute("INSERT OR REPLACE INTO area_ingest_log VALUES(?,?,?,?,?)",
                (dataset, period, rows, total, datetime.now().isoformat(timespec="seconds")))
    con.commit()
    mark = "" if total is None or total == rows else f"  ! 원본 {total:,}건과 다름"
    log(f"  {dataset} {period}: {rows:,}건{mark}")


# ── 좌표 변환 (GRS80 횡단 메르카토르) ────────────────────────────────────
_A, _F = 6378137.0, 1 / 298.257222101
_E2 = _F * (2 - _F)
_EP2 = _E2 / (1 - _E2)


def _m(lat: float) -> float:
    e2 = _E2
    return _A * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * lat
                 - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * math.sin(2 * lat)
                 + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * math.sin(4 * lat)
                 - (35 * e2 ** 3 / 3072) * math.sin(6 * lat))


def tm_forward(lat: float, lng: float, lat0: float, lng0: float, k0: float, x0: float, y0: float) -> tuple[float, float]:
    phi, lam = math.radians(lat), math.radians(lng)
    n = _A / math.sqrt(1 - _E2 * math.sin(phi) ** 2)
    t, c, a = math.tan(phi) ** 2, _EP2 * math.cos(phi) ** 2, (lam - math.radians(lng0)) * math.cos(phi)
    x = x0 + k0 * n * (a + (1 - t + c) * a ** 3 / 6 + (5 - 18 * t + t ** 2 + 72 * c - 58 * _EP2) * a ** 5 / 120)
    y = y0 + k0 * (_m(phi) - _m(math.radians(lat0)) + n * math.tan(phi) * (
        a ** 2 / 2 + (5 - t + 9 * c + 4 * c ** 2) * a ** 4 / 24 + (61 - 58 * t + t ** 2 + 600 * c - 330 * _EP2) * a ** 6 / 720))
    return x, y


def tm_inverse(x: float, y: float, lat0: float, lng0: float, k0: float, x0: float, y0: float) -> tuple[float, float]:
    m = _m(math.radians(lat0)) + (y - y0) / k0
    mu = m / (_A * (1 - _E2 / 4 - 3 * _E2 ** 2 / 64 - 5 * _E2 ** 3 / 256))
    e1 = (1 - math.sqrt(1 - _E2)) / (1 + math.sqrt(1 - _E2))
    phi1 = (mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu)
            + (151 * e1 ** 3 / 96) * math.sin(6 * mu) + (1097 * e1 ** 4 / 512) * math.sin(8 * mu))
    n1 = _A / math.sqrt(1 - _E2 * math.sin(phi1) ** 2)
    t1, c1 = math.tan(phi1) ** 2, _EP2 * math.cos(phi1) ** 2
    r1 = _A * (1 - _E2) / (1 - _E2 * math.sin(phi1) ** 2) ** 1.5
    d = (x - x0) / (n1 * k0)
    phi = phi1 - (n1 * math.tan(phi1) / r1) * (
        d ** 2 / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * _EP2) * d ** 4 / 24
        + (61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * _EP2 - 3 * c1 ** 2) * d ** 6 / 720)
    lam = math.radians(lng0) + (d - (1 + 2 * t1 + c1) * d ** 3 / 6
                                + (5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * _EP2 + 24 * t1 ** 2) * d ** 5 / 120) / math.cos(phi1)
    return math.degrees(phi), math.degrees(lam)


# 중부원점 (EPSG:5181) — 상권 중심 좌표
def from_5181(x: float, y: float) -> tuple[float, float]:
    return tm_inverse(x, y, 38.0, 127.0, 1.0, 200_000.0, 500_000.0)


# UTM-K (EPSG:5179) — 국가지점번호, 250m 격자
def to_5179(lat: float, lng: float) -> tuple[float, float]:
    return tm_forward(lat, lng, 38.0, 127.5, 0.9996, 1_000_000.0, 2_000_000.0)


_GX = "가나다라마바사"          # 700km ~
_GY = "가나다라마바사아"        # 1300km ~
CELL_M = 250


def cell_of(lat: float, lng: float) -> str:
    """좌표가 속한 250m 격자 id (국가지점번호 방식: '다사' + 동서 4자리 + 남북 4자리, 10m 단위)"""
    x, y = to_5179(lat, lng)
    x, y = int(x // CELL_M) * CELL_M, int(y // CELL_M) * CELL_M
    return cell_at(x, y)


def cell_at(x: int, y: int) -> str:
    return f"{_GX[x // 100_000 - 7]}{_GY[y // 100_000 - 13]}{(x % 100_000) // 10:04d}{(y % 100_000) // 10:04d}"


def cell_xy(cell: str) -> tuple[int, int]:
    return (_GX.index(cell[0]) + 7) * 100_000 + int(cell[2:6]) * 10, (_GY.index(cell[1]) + 13) * 100_000 + int(cell[6:10]) * 10


def neighbors(cell: str) -> list[str]:
    """그 격자와 맞닿은 8개를 더한 9개 (약 750m 범위)"""
    x, y = cell_xy(cell)
    return [cell_at(x + dx * CELL_M, y + dy * CELL_M) for dy in (-1, 0, 1) for dx in (-1, 0, 1)]


def station_key(name: str) -> str:
    """역 이름을 데이터셋끼리 맞춘다: '서울역' → '서울', '잠실(송파구청)' → '잠실'"""
    n = name.split("(")[0].strip()
    return n[:-1] if n.endswith("역") and len(n) > 2 else n
