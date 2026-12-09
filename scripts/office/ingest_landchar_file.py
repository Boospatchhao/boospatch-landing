# -*- coding: utf-8 -*-
"""토지특성정보 일괄 파일로 건물의 용도지역·도로를 한 번에 채운다 (2026-12-09 대표 지시: 필지별 VWorld 호출 대신 일괄 파일 먼저).

  python -m scripts.office.ingest_landchar_file --file "받은 파일.zip"        # 채우기
  python -m scripts.office.ingest_landchar_file --file "받은 파일.csv" --dry  # 세기만

파일: 브이월드 > 공간정보 다운로드 > 토지특성정보 (데이터셋 dsId=4) 의 "서울특별시 토지특성정보" CSV (AL_D195, 시도 단위 한 파일).
      내려받으려면 브이월드 로그인이 필요해서 사람이 받아야 한다. zip 그대로 줘도 된다.
열 순서 (브이월드 '국가중점데이터 컬럼정의서' AL_D195):
   1 고유번호(PNU)  8 기준연도  9 기준월  12 토지면적  13 용도지역코드1  14 용도지역명1
  23 도로접면코드  24 도로접면  25 공시지가  26 데이터기준일자
한 필지에 여러 해가 있으면 가장 최근 기준연도·월을 쓴다.

채우는 대상: building.zoning 이 비어 있는 건물 (대장만으로 만든 가벼운 행). 거래로 만든 행의 값(VWorld 토지특성)은 덮지 않는다.
채우는 값: zoning(용도지역, _rules.norm_zoning), far_limit(조례 한도), road_side(도로접면 원문), road_class(대로변/이면도로)
"""
from __future__ import annotations

import argparse
import csv
import io
import sys
import zipfile
from collections import Counter
from pathlib import Path

from ._common import log, office_db, set_meta
from ._rules import far_limit, norm_zoning, road_class

sys.stdout.reconfigure(encoding="utf-8")

I_PNU, I_YEAR, I_MONTH, I_ZONE, I_ROAD, I_DATE = 0, 7, 8, 13, 23, 25


def open_text(path: Path):
    """(줄 반복자, 안쪽 파일 이름). zip 이면 안의 첫 csv/txt 를 연다. 인코딩은 cp949 → utf-8 순으로 본다"""
    if path.suffix.lower() == ".zip":
        z = zipfile.ZipFile(path)
        name = next(n for n in z.namelist() if n.lower().endswith((".csv", ".txt")))
        raw = z.read(name)
    else:
        name, raw = path.name, path.read_bytes()
    for enc in ("utf-8-sig", "cp949"):
        try:
            return io.StringIO(raw.decode(enc)), name
        except UnicodeDecodeError:
            continue
    raise SystemExit("파일 글자 인코딩을 읽지 못했어요 (cp949, utf-8 아님)")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", required=True)
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args()
    path = Path(a.file)
    text, inner = open_text(path)
    head = text.readline()
    delim = "|" if head.count("|") > head.count(",") else ","
    text.seek(0)
    con = office_db()
    want = {r["pnu"]: r["id"] for r in con.execute("SELECT id, pnu FROM building WHERE zoning IS NULL")}
    best: dict[str, tuple] = {}
    years: Counter = Counter()
    n_rows = 0
    for row in csv.reader(text, delimiter=delim):
        if len(row) <= I_ROAD or not (len(row[I_PNU]) == 19 and row[I_PNU].isdigit()):
            continue   # 머리글이나 깨진 줄
        n_rows += 1
        pnu = row[I_PNU]
        if pnu not in want:
            continue
        key = (row[I_YEAR], row[I_MONTH])
        if pnu not in best or key > best[pnu][0]:
            best[pnu] = (key, row[I_ZONE].strip(), row[I_ROAD].strip(), row[I_DATE].strip() if len(row) > I_DATE else "")
    upd = []
    stats: Counter = Counter()
    for pnu, (key, zone, road, _d) in best.items():
        years[key[0]] += 1
        z = norm_zoning(zone)
        if z is None and road_class(road) is None:
            stats["파일에 있지만 값이 '지정되지않음'"] += 1
            continue
        upd.append((z, far_limit(z), road or None, road_class(road), want[pnu]))
    log(f"파일: {path.name} (안쪽 {inner}) · 필지 행 {n_rows:,} · 구분자 '{delim}'")
    log(f"기준 연도별 (채울 건물 기준): {dict(sorted(years.items()))}")
    log(f"용도지역이 빈 건물 {len(want):,}곳 중 채울 수 있는 건물 {len(upd):,}곳 · 파일에 없는 건물 {len(want) - len(best):,}곳"
        + "".join(f" · {k} {v:,}곳" for k, v in stats.items()))
    if a.dry:
        return
    con.executemany("UPDATE building SET zoning=?, far_limit=?, road_side=?, road_class=? WHERE id=? AND zoning IS NULL", upd)
    set_meta(con, "landchar_file", {"file": path.name, "inner": inner, "years": dict(years), "filled": len(upd),
                                     "missing": len(want) - len(best)})
    con.commit()
    left = con.execute("SELECT SUM(zoning IS NULL), SUM(road_class IS NULL) FROM building WHERE reg=1").fetchone()
    log(f"채운 뒤 대장 기준 건물 중 용도지역 없음 {left[0]:,}곳 · 도로 구분 없음 {left[1]:,}곳")


if __name__ == "__main__":
    main()
