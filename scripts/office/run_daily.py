# -*- coding: utf-8 -*-
"""오피스/건물 하루 한 번 갱신 — 실거래 수집 → 필지 매칭 → 집계·추정가 → 주변 상권 통계

  python -m scripts.office.run_daily              # 최근 3개월 다시 받고, 못 한 매칭을 이어서
  python -m scripts.office.run_daily --months 36  # 처음부터 (원본 캐시가 있으면 호출하지 않는다)

예약 작업 (2026-12-07 대표 지시): 이 PC 의 Windows 예약 작업 "Boospatch_Office_Daily" 가 매일 04:00 에
  scripts/office/run_daily_task.cmd 를 돌린다. 화면 출력은 data/office/logs/run_daily_YYYYMMDD.log,
  단계별 결과는 data/office/logs/last_run.json. 실패한 단계가 있어도 다음 단계는 계속하고,
  빠진 날짜는 다음 실행에서 이어서 받는다 (실거래 최근 3개월, 생활인구 격자 최근 35일 zip, 행정동 최근 2개월, 지하철 최근 30일)

이어서 돌려도 안전하다
  · 원본 응답은 data/office/raw.db 에 남아 있어 같은 호출을 다시 하지 않는다
  · 매칭은 아직 안 본 거래만 최근 거래부터 보고, 다음 단계에서 오류 거래와 재매칭 대기(deal.rematch=1)를 본다
  · 공공 API 는 하루 한도의 70% 까지만 쓴다. 넘으면 그 단계만 멈추고 남은 일은 다음 날로 넘긴다
  · 공공 API 가 요청제한(쿼터)을 알리면 그 자리에서 멈추고 집계까지는 마친다.
    남은 거래는 다음 실행에서 이어진다 (실제 한도는 포털 마이페이지 기준이다)
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from datetime import datetime

from ._common import DATA, ROOT, log

sys.stdout.reconfigure(encoding="utf-8")


STEPS: list[dict] = []


def run(*args: str) -> int:
    log("▶", " ".join(args))
    t0 = time.time()
    try:
        code = subprocess.call([sys.executable, "-u", "-m", *args], cwd=ROOT)
    except Exception as e:   # 파이썬을 못 띄운 경우까지 기록한다
        log("  ! 실행 실패:", e)
        code = -1
    STEPS.append({"step": " ".join(args), "code": code, "sec": round(time.time() - t0)})
    if code:
        log(f"  ! 실패 (종료 코드 {code}). 다음 단계는 계속하고, 빠진 것은 다음 실행에서 이어서 받아요")
    return code


def snapshot() -> dict:
    """수집 앞뒤로 세어 두는 값 (아침 확인용): 실거래 건수, 재매칭 대기, 건물 수, 주변 상권 요약 건물 수"""
    import sqlite3
    out: dict = {}
    try:
        con = sqlite3.connect(f"file:{(DATA / 'office.db').as_posix()}?mode=ro", uri=True)
        one = lambda q: con.execute(q).fetchone()[0]
        out["deals"] = one("SELECT COUNT(*) FROM deal")
        out["deals_matched"] = one("SELECT COUNT(*) FROM deal WHERE building_id IS NOT NULL")
        out["rematch_waiting"] = one("SELECT COUNT(*) FROM deal WHERE rematch=1")
        out["match_errors"] = one("SELECT COUNT(*) FROM deal WHERE building_id IS NULL AND match_note LIKE 'error:%'")
        out["buildings"] = one("SELECT COUNT(*) FROM building")
        out["buildings_priced"] = one("SELECT COUNT(*) FROM building WHERE last_deal_amount IS NOT NULL")   # 가격이 나오는 건물
        try:
            out["summary_buildings"] = one("SELECT COUNT(*) FROM building_area_summary WHERE key LIKE 'b%'")
        except sqlite3.Error:
            out["summary_buildings"] = None
        con.close()
    except Exception as e:   # 세지 못해도 수집은 계속한다
        out["error"] = type(e).__name__
    return out


def run_node(script: str, *args: str) -> int:
    """화면과 같은 계산 코드를 쓰는 단계 (Node)"""
    import shutil
    log("▶ node", script, *args)
    t0 = time.time()
    node = shutil.which("node")
    try:
        code = subprocess.call([node, script, *args], cwd=ROOT) if node else -1
        if not node:
            log("  ! node 를 찾지 못했어요")
    except Exception as e:
        log("  ! 실행 실패:", e)
        code = -1
    STEPS.append({"step": "node " + script, "code": code, "sec": round(time.time() - t0)})
    if code:
        log(f"  ! 실패 (종료 코드 {code}). 화면은 요약이 없는 건물만 바로 계산해서 보여줘요")
    return code


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--months", type=int, default=3)
    a = ap.parse_args()
    started = datetime.now().isoformat(timespec="seconds")
    before = snapshot()
    run("scripts.office.backup")   # 사용자 DB + 거래-건물 연결을 backups/ 에 날짜 붙여 남기고 30일 지난 것은 지운다
    # 화면이 Supabase 를 쓰면 제보·현장조사의 원본은 Supabase 에 있다. 먼저 로컬에 백업하고 로컬 office_user.db 를 그 내용으로 맞춘다
    # (통계 단계가 현장조사를 로컬 파일에서 읽는다). 실패하면 끝의 올리기를 건너뛴다
    supa = False
    try:
        from ._common import env_key
        supa = env_key("OFFICE_DB_BACKEND") == "supabase"
    except SystemExit:
        pass
    if supa:
        run("scripts.office.deploy.backup_remote", "--pull")
    run("scripts.office.ingest_deals", "--all", "--months", str(a.months))
    # 건축물대장: 서울시 대장 전체 표를 7일마다 새로 받는다 (매칭은 이 표를 써서 건축HUB API 를 거의 안 부른다)
    run("scripts.office.ingest_bldrgst_seoul", "--if-older", "7")
    # 대장에 있는 비주거 건물을 전부 건물 표에 넣는다 — 실거래가 없어도 핀이 찍힌다 (2026-12-09 대표 지시).
    # 필지 위치는 아직 안 받은 동만 받는다 (다 받았으면 호출 0). 매칭보다 먼저 돌아야 거래가 붙을 건물 행이 있다
    run("scripts.office.ingest_parcels")
    run("scripts.office.build_registry")
    run("scripts.office.match_buildings", "--all")              # 새 거래
    run("scripts.office.match_buildings", "--all", "--pending")  # 오류 거래 재시도 + 대기 중인 재매칭
    # API 는 하루 한도의 70% 까지만 쓴다 (_common.BUDGET_SHARE). 넘으면 그 단계만 멈추고 남은 일은 다음 날로
    run("scripts.office.build_stats")
    # 주변 상권: 생활인구(250m 격자)는 OpenAPI 가 가장 최근 하루 치만 준다. 빠진 날은 열린데이터광장 zip 으로 채운다
    # 분기 통계는 새 분기가 올라왔을 때만, 지하철은 아직 안 받은 날만 받는다
    run("scripts.office.ingest_area")
    run("scripts.office.ingest_living_zip", "--days", "35")
    run("scripts.office.build_area")
    run("scripts.office.ingest_public_rent")   # 공공 통계 임대료·공실률 (13-6)
    # 주변 상권 요약을 건물마다 미리 계산해 둔다 (화면은 이 표만 읽는다). 수집 결과가 그대로면 건너뛴다
    run_node("scripts/office/build_area_summary.mjs")
    # 화면이 Supabase 를 읽고 있으면(.env.local 의 OFFICE_DB_BACKEND=supabase) 수집 결과를 office 스키마로 다시 올린다.
    # · 앞 단계가 하나라도 실패했으면 올리지 않는다 (Supabase 는 어제 올린 상태 그대로 둔다)
    # · Supabase 의 사용자 데이터(제보, 조사 요청, 현장조사, 사진 기록)는 첫머리에서 로컬에 백업했다
    # · 올리기는 한 묶음이라 도중에 실패하면 전부 되돌아간다 (mirror_to_supabase)
    upload = "꺼짐"
    if supa:
        broken = [s["step"] for s in STEPS if s["code"]]
        if broken:
            upload = "건너뜀 (앞 단계 실패: " + ", ".join(broken) + ")"
            log("  ! 앞 단계가 실패해서 Supabase 로 올리지 않아요. Supabase 는 지난번 올린 상태 그대로예요")
        else:
            upload = "성공" if run("scripts.office.deploy.mirror_to_supabase", "--apply") == 0 else "실패 (전부 되돌림)"
    failed = [s for s in STEPS if s["code"]]
    logs = DATA / "logs"
    logs.mkdir(parents=True, exist_ok=True)
    (logs / "last_run.json").write_text(json.dumps({
        "started": started, "finished": datetime.now().isoformat(timespec="seconds"), "ok": not failed, "steps": STEPS,
        "upload": upload, "before": before, "after": snapshot(),
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    log("완료" if not failed else f"실패한 단계 {len(failed)}개: " + ", ".join(s["step"] for s in failed))
    sys.exit(1 if failed else 0)


def _alive(pid: int) -> bool:
    out = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True, errors="replace").stdout
    return str(pid) in out and "python" in out.lower()


def locked_main() -> None:
    """같은 수집이 두 개 겹쳐 돌지 않게 한다 (2026-12-11: 절전에서 깨어나며 전날 실행과 예약 실행이 겹쳤다)"""
    import os
    lock = DATA / "logs" / "run_daily.lock"
    lock.parent.mkdir(parents=True, exist_ok=True)
    if lock.exists():
        try:
            pid = int(lock.read_text().strip() or 0)
        except ValueError:
            pid = 0
        if pid and _alive(pid):
            log(f"다른 수집이 돌고 있어 건너뛰어요 (PID {pid})")
            sys.exit(0)
    lock.write_text(str(os.getpid()))
    try:
        main()
    finally:
        try:
            if lock.read_text().strip() == str(os.getpid()):
                lock.unlink()
        except OSError:
            pass


if __name__ == "__main__":
    locked_main()
