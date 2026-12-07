# -*- coding: utf-8 -*-
"""화면 상태 확인용 픽스처 DB — 실제 서비스 데이터가 아니다.

  python -m scripts.office.make_fixture          # 임대 상태 확인용
  python -m scripts.office.make_fixture --long   # 글자 깨짐 확인용 긴 값까지 (기획서 13-3)
  OFFICE_DB_FILE=office.fixture.db npx next start -p 3101

현장조사 임대료가 아직 없어서(기획서 11장 7번) 실제 화면에는 공공 통계나 빈 임대 블록만 나온다.
'실계약 있음'(C-5), '주변 평균'(C-6), '6개월 지남' 상태가 맞게 그려지는지 보려고
office.db 를 복사한 뒤 역삼동 건물 몇 곳에 가짜 조사값을 넣는다.
복사본(office.fixture.db)에만 쓰고 office.db 는 건드리지 않는다.
"""
from __future__ import annotations

import sqlite3
import statistics
import sys
from datetime import date, timedelta

from ._common import DATA, M2_PER_PY, OFFICE_DB, log

sys.stdout.reconfigure(encoding="utf-8")
FIXTURE = DATA / "office.fixture.db"
DONG = "1168010100"  # 역삼동


def main() -> None:
    # 파일을 그대로 복사하면 수집기가 쓰는 중일 때 깨진 사본이 나온다. SQLite 백업으로 뜬다
    for f in (FIXTURE, FIXTURE.with_name(FIXTURE.name + "-wal"), FIXTURE.with_name(FIXTURE.name + "-shm")):
        f.unlink(missing_ok=True)
    src = sqlite3.connect(f"file:{OFFICE_DB.as_posix()}?mode=ro", uri=True, timeout=120)
    con = sqlite3.connect(FIXTURE)
    src.backup(con)
    src.close()
    con.row_factory = sqlite3.Row
    con.execute("DELETE FROM rent_survey")
    today = date.today()
    recent, old = (today - timedelta(days=6)).isoformat(), (today - timedelta(days=260)).isoformat()
    seed = con.execute("""SELECT b.id, b.lat, b.lng FROM building b WHERE b.dong_code=? AND b.kind='nls' AND b.floors_down>0
                          AND b.last_deal_amount IS NOT NULL AND EXISTS(SELECT 1 FROM building_floor f WHERE f.building_id=b.id)
                          ORDER BY b.last_deal_date DESC LIMIT 1""", (DONG,)).fetchone()
    # 기준 건물에서 가까운 순으로 14곳 (반경 500m 안에 표본이 모이게)
    bs = con.execute("""SELECT b.id, b.jibun FROM building b WHERE b.dong_code=? AND b.kind IN ('nls','office')
                        AND b.last_deal_amount IS NOT NULL AND EXISTS(SELECT 1 FROM building_floor f WHERE f.building_id=b.id)
                        ORDER BY (b.lat-?)*(b.lat-?) + (b.lng-?)*(b.lng-?) LIMIT 14""",
                     (DONG, seed["lat"], seed["lat"], seed["lng"], seed["lng"])).fetchall()
    ins = ("INSERT INTO rent_survey(building_id,floor_band,area,deposit,rent,fee,rent_ppy,basis,survey_date,method,contract_ym) "
           "VALUES(?,?,?,?,?,?,?,?,?,?,?)")
    base = {"B": 95_000, "1": 197_000, "2": 134_000, "3+": 123_000}
    own = bs[0]["id"] if bs else None
    for i, b in enumerate(bs[1:], 1):  # 주변 건물: 층마다 실계약
        for band, v in base.items():
            ppy = int(v * (0.86 + 0.03 * (i % 9)))
            con.execute(ins, (b["id"], band, 100, None, int(ppy * 100 / M2_PER_PY), None, ppy, "contract",
                              old if i == 1 and band == "3+" else recent, "현장 방문", None))
    if own:  # 기준 건물: 1층·2층 실계약, 나머지 층은 주변 평균
        for band, d in (("1", recent), ("2", recent)):
            con.execute(ins, (own, band, 100, 200_000_000, int(base[band] * 100 / M2_PER_PY), 500_000, base[band], "contract", d, "현장 방문", "2025-03"))
    con.execute("UPDATE building SET has_rent=EXISTS(SELECT 1 FROM rent_survey s WHERE s.building_id=building.id)")
    vals = [r[0] for r in con.execute("SELECT rent_ppy FROM rent_survey WHERE floor_band='1' AND basis='contract'")]
    con.execute("UPDATE area_stat SET rent1f_ppy=?, survey_n=?, vacancy=0.112, vacancy_quarter='2분기' WHERE code=?",
                (int(statistics.median(vals)) if vals else None, len(bs), DONG))
    con.commit()
    log(f"픽스처 {FIXTURE.name}: 조사 {con.execute('SELECT COUNT(*) FROM rent_survey').fetchone()[0]}건")
    log(f"  실계약 있음(C-5): /office/b/{own}  ({bs[0]['jibun'] if bs else ''})")
    near = con.execute("""SELECT id, jibun FROM building WHERE dong_code=? AND has_rent=0 AND kind IN ('nls','office')
                          AND last_deal_amount IS NOT NULL ORDER BY (lat-?)*(lat-?) + (lng-?)*(lng-?) LIMIT 1""",
                       (DONG, seed["lat"], seed["lat"], seed["lng"], seed["lng"])).fetchone()
    if near:
        log(f"  주변 평균(C-6): /office/b/{near['id']}  ({near['jibun']})")
    public_sample(con)
    if "--long" in sys.argv and own:
        stretch(con, own)


def public_sample(con) -> None:
    """공공 통계 임대료(13-6) 화면 확인용 견본 값. 실제 한국부동산원 값이 아니다 (R_ONE_API_KEY 로 받으면 바뀐다)"""
    from .ingest_public_rent import DDL as PR_DDL
    con.executescript(PR_DDL)
    if "rent1f_public_ppy" not in [r[1] for r in con.execute("PRAGMA table_info(area_stat)")]:
        con.execute("ALTER TABLE area_stat ADD COLUMN rent1f_public_ppy INTEGER")
    regions = {"서울>강남>강남대로": (37.4979, 127.0276), "서울>강남>테헤란로": (37.5045, 127.0490), "서울>강남>논현역": (37.5110, 127.0216)}
    won = {"B": 62_000, "1": 182_000, "2": 104_000, "3+": 88_000}
    con.execute("DELETE FROM public_rent"); con.execute("DELETE FROM public_rent_region")
    for i, (full, (lat, lng)) in enumerate(regions.items()):
        con.execute("INSERT INTO public_rent_region VALUES(?,?,?,?)", (full, full.split(">")[-1], lat, lng))
        for band, v in won.items():
            con.execute("INSERT INTO public_rent VALUES(?,?,?,?,?,?)", (full.split(">")[-1], full, band, int(v * (1 - 0.06 * i)), "202503", "mid"))
    con.execute("UPDATE area_stat SET rent1f_public_ppy=? WHERE level='dong' AND gu_code='11680'", (won["1"],))
    con.commit()
    log("  공공 통계 견본: 강남대로, 테헤란로, 논현역 (화면 확인용)")


def stretch(con, own: int) -> None:
    """기획서 13-3 검사용: 일부러 긴 값(긴 건물명, 긴 상권·동 이름, 큰 금액)을 넣는다"""
    long_name = "부스패치 테스트 아주 긴 건물 이름 강남대로 제일 오피스타워 별관 동관"
    con.execute("UPDATE building SET name=?, road_addr=? WHERE id=?",
                (long_name, "서울특별시 강남구 테헤란로 아주긴도로명테스트길 123-4567 (역삼동, 부스패치테스트빌딩)", own))
    # 금액: 6자리 억(12조 3,456억 수준)과 100억 미만 소수
    ids = [r[0] for r in con.execute("SELECT id FROM building WHERE dong_code=? AND last_deal_amount IS NOT NULL ORDER BY last_deal_date DESC LIMIT 6", (DONG,))]
    for i, bid in enumerate(ids):
        amt = [123_456 * 100_000_000, 98_765 * 100_000_000, 55_5 * 10_000_000, 999 * 100_000_000, 12_345 * 100_000_000, 88_3 * 10_000_000][i]
        con.execute("UPDATE building SET last_deal_amount=? WHERE id=?", (amt, bid))
        con.execute("UPDATE deal SET amount=? WHERE building_id=? AND deal_date=(SELECT last_deal_date FROM building WHERE id=?)", (amt, bid, bid))
    link = con.execute("SELECT trade_code, adong_code FROM building_area_link WHERE building_id=?", (own,)).fetchone()
    if link and link[0]:
        con.execute("UPDATE trade_area SET name=? WHERE code=?", ("강남역 테스트 아주 긴 상권 이름 먹자골목 일대 확장구역", link[0]))
    if link and link[1]:
        con.execute("UPDATE trade_area SET adong_name=? WHERE adong_code=?", ("역삼테스트아주긴행정동이름1동", link[1]))
    con.execute("UPDATE building_tenant SET name=name")
    con.commit()
    log(f"  긴 값 넣음: /office/b/{own}")


if __name__ == "__main__":
    main()
