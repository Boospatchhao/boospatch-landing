# -*- coding: utf-8 -*-
"""배포 DB 설정 — 스키마 이름과 접속 정보는 여기 한 곳에서만 읽는다 (2026-12-08 대표 지시)

나중에 부스패치 계정과 연결하거나 회사 프로젝트로 옮길 때는 환경변수만 바꾸면 된다.
화면 쪽 짝: app/office/_data/remoteConfig.ts (같은 환경변수 이름)

  OFFICE_DB_SCHEMA            스키마 이름 (기본 office). 영문 소문자·숫자·밑줄만
  SUPABASE_DB_URL             Postgres 연결 문자열 (서버 전용)
  SUPABASE_URL                프로젝트 주소 (Storage)
  SUPABASE_SERVICE_ROLE_KEY   서버 전용 키 (Storage 올리기·서명 URL)
  OFFICE_PHOTO_BUCKET         사진 버킷 이름 (기본 office-photos)
  OFFICE_PG_SSL               no-verify 면 서버 인증서 검증을 끈다 (기본은 verify-full)

키 값은 출력하지 않는다. 없으면 이름만 알려 주고 멈춘다.
"""
from __future__ import annotations

import os
import re

from .._common import env_key


def schema() -> str:
    s = os.environ.get("OFFICE_DB_SCHEMA") or _dotenv("OFFICE_DB_SCHEMA") or "office"
    if not re.fullmatch(r"[a-z][a-z0-9_]{0,30}", s) or s in ("public", "auth", "storage", "extensions"):
        raise SystemExit("OFFICE_DB_SCHEMA 는 영문 소문자·숫자·밑줄로, public 같은 기존 스키마 이름은 쓸 수 없어요")
    return s


def _dotenv(name: str) -> str:
    try:
        return env_key(name)
    except SystemExit:
        return ""
    except Exception:
        return ""


def db_url() -> str:
    """연결 문자열. 비밀번호에 @ : / ? # % 같은 글자가 그대로 들어 있어도 되게, 마지막 @ 를 기준으로 나눠 비밀번호를 인코딩한다"""
    from urllib.parse import quote, unquote
    raw = env_key("SUPABASE_DB_URL")
    m = re.match(r"^(postgres(?:ql)?://)([^:/@]+):(.*)@([^@/]+)(/.*)?$", raw, re.S)
    if not m:
        return raw
    scheme, user, pw, host, rest = m.groups()
    return f"{scheme}{user}:{quote(unquote(pw), safe='')}@{host}{rest or '/postgres'}"


def connect_kwargs() -> dict:
    """접속 옵션: 서버 인증서를 Supabase 루트 인증서로 검증한다 (verify-full). OFFICE_PG_SSL=no-verify 일 때만 끈다"""
    from pathlib import Path
    if (os.environ.get("OFFICE_PG_SSL") or _dotenv("OFFICE_PG_SSL")) == "no-verify":
        return {"sslmode": "require"}
    ca = Path(__file__).with_name("supabase-ca-2021.crt")
    path = str(ca)
    if not path.isascii():   # libpq(Windows)는 한글이 든 경로를 못 읽는다. 상대 경로로, 그것도 안 되면 임시 폴더에 복사해서 쓴다
        try:
            path = os.path.relpath(ca)
        except ValueError:
            path = str(ca)
        if not path.isascii():
            import shutil
            import tempfile
            path = str(Path(tempfile.gettempdir()) / ca.name)
            shutil.copyfile(ca, path)
    return {"sslmode": "verify-full", "sslrootcert": path}


def supabase_url() -> str:
    return env_key("SUPABASE_URL")


def service_key() -> str:
    return env_key("SUPABASE_SERVICE_ROLE_KEY")


def photo_bucket() -> str:
    return os.environ.get("OFFICE_PHOTO_BUCKET") or _dotenv("OFFICE_PHOTO_BUCKET") or "office-photos"


def schema_sql(text: str) -> str:
    """schema.sql 의 {{schema}} 자리에 스키마 이름을 넣는다"""
    return text.replace("{{schema}}", schema())
