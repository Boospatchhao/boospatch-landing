# -*- coding: utf-8 -*-
"""서울 생활인구(250m 격자) 한 달 치를 열린데이터광장 zip 으로 한 번에 채운다

  python -m scripts.office.ingest_living_zip            # 최근 28일 중 아직 없는 날
  python -m scripts.office.ingest_living_zip --days 35

왜 zip 인가
  격자 OpenAPI(Se250MSpopLocalResd)는 날짜를 고를 수 없고 '4일 전 하루 치'만 준다.
  기획서 12-4 는 최근 1개월 평일·주말 평균이 필요하다. 처음 한 달은 데이터셋 페이지의
  파일(일별 zip, 지난달은 월별 zip)로 채우고, 그 뒤로는 ingest_area.py 가 매일 API 로 하루씩 더한다.
  (2026-12-07 대표 결정)

이미 받은 날(area_ingest_log 의 living_grid)은 건너뛴다. API 로 받은 날과 겹치지 않는다.
"""
from __future__ import annotations

import argparse
import csv
import io
import sys
import tempfile
import time
import urllib.request
import zipfile
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

from ._area_db import add_grid_day, ensure, logged, prune_living, to_float, write_log
from ._common import log, office_db

sys.stdout.reconfigure(encoding="utf-8")
PAGE = "https://data.seoul.go.kr/dataList/OA-22784/S/1/datasetView.do"
DOWNLOAD = "https://datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do?&useCache=false"
LAG_DAYS = 4   # 열린데이터광장은 4일 전 자료까지 올린다


def download(seq: str, dest: Path) -> Path | None:
    """seq: 일별 'YYMMDD', 월별 'YYMM'. 파일이 아니면(목록에 없음) None"""
    body = f"infId=OA-22784&seqNo=&seq={seq}&infSeq=1".encode()
    req = urllib.request.Request(DOWNLOAD, data=body, method="POST", headers={
        "User-Agent": "Mozilla/5.0", "Referer": PAGE, "Content-Type": "application/x-www-form-urlencoded"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=600) as r:
                if "zip" not in (r.headers.get("Content-Disposition") or "") and "msdownload" not in (r.headers.get("Content-Type") or ""):
                    return None
                with open(dest, "wb") as fp:
                    while chunk := r.read(1 << 20):
                        fp.write(chunk)
            return dest
        except Exception as e:  # 큰 파일이라 끊기면 다시 받는다
            log(f"  ! {seq} 다운로드 실패({type(e).__name__}), 다시 시도")
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"{seq} 다운로드 실패")


def load_csv(con, raw: io.BufferedReader, wanted: set[str]) -> dict[str, int]:
    """CSV 한 개를 읽어 날짜별로 더한다. 열: 기준일ID, 시간대구분, 행정동코드, 250M격자, 총생활인구수, ..."""
    agg: dict[str, dict] = defaultdict(lambda: defaultdict(float))
    cells: dict[str, dict] = defaultdict(dict)
    rows: dict[str, int] = defaultdict(int)
    reader = csv.reader(io.TextIOWrapper(raw, encoding="cp949", errors="replace", newline=""))
    next(reader, None)
    for r in reader:
        if len(r) < 5:
            continue
        ymd = r[0].strip()
        if ymd not in wanted:
            continue
        cell = r[3].strip()
        agg[ymd][(cell, int(r[1]))] += to_float(r[4])
        cells[ymd][cell] = r[2].strip()
        rows[ymd] += 1
    for ymd in sorted(agg):
        add_grid_day(con, ymd, agg[ymd], cells[ymd])
        write_log(con, "living_grid", ymd, rows[ymd], None)   # 파일은 원본 건수를 따로 주지 않는다
    return rows


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=28)
    a = ap.parse_args()
    con = office_db()
    ensure(con)
    last = date.today() - timedelta(days=LAG_DAYS)
    days = [(last - timedelta(days=i)) for i in range(a.days)]
    todo = sorted(d.strftime("%Y%m%d") for d in days if not logged(con, "living_grid", d.strftime("%Y%m%d")))
    if not todo:
        log("생활인구 격자: 받을 날이 없어요")
        return
    log(f"생활인구 격자: {todo[0]} ~ {todo[-1]} 중 {len(todo)}일")

    # 이번 달은 일별 zip, 지난달 이전은 월별 zip (데이터셋 페이지의 파일 목록 방식)
    this_month = date.today().strftime("%Y%m")
    seqs: dict[str, set[str]] = defaultdict(set)
    for ymd in todo:
        seqs[ymd[2:] if ymd[:6] == this_month else ymd[2:6]].add(ymd)

    with tempfile.TemporaryDirectory() as tmp:
        for seq, wanted in sorted(seqs.items()):
            path = download(seq, Path(tmp) / f"{seq}.zip")
            if path is None and len(seq) == 6:
                # 이번 달 일별 파일이 아직 없으면 그 날은 다음 실행(또는 API)에서 채운다
                log(f"  {seq}: 일별 파일이 아직 없어요")
                continue
            if path is None:
                log(f"  ! {seq}: 월별 파일을 찾지 못했어요")
                continue
            got: dict[str, int] = {}
            with zipfile.ZipFile(path) as z:
                for info in z.infolist():
                    if info.filename.lower().endswith(".csv"):
                        got.update(load_csv(con, z.open(info), wanted))
            missing = sorted(wanted - set(got))
            log(f"  {seq}: {len(got)}일 · {sum(got.values()):,}건" + (f" · 없는 날 {missing}" if missing else ""))
            path.unlink(missing_ok=True)
    prune_living(con)
    n = con.execute("SELECT COUNT(DISTINCT period) FROM area_ingest_log WHERE dataset='living_grid'").fetchone()[0]
    log(f"생활인구 격자 수집 일수: {n}")


if __name__ == "__main__":
    main()
