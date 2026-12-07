# 오피스/건물 배포 계획 (Vercel + Supabase) — 계획 단계

2026-12-07 작성. 아직 배포하지 않아요. 이 문서와 스키마를 보고 정해 주시면 옮겨요.

## 지금 구조와 바꿀 구조

| 부분 | 지금 (이 PC) | 바꿀 곳 |
| --- | --- | --- |
| 화면, API | `next start` (로컬) | Vercel (기존 boospatch-landing 프로젝트) |
| 수집 결과 DB | `data/office/office.db` SQLite 약 370MB | Supabase Postgres + PostGIS, 스키마 `office` (`schema.sql`) |
| 사용자 제보·사진 기록 | `data/office/office_user.db` | 같은 Supabase DB 의 `office.rent_report`, `survey_request`, `building_photo` |
| 건물 사진 파일 | `data/office/photos/` | Supabase Storage 버킷 `office-photos` (비공개, 서버가 서명 URL 로 내려줌) |
| 공공 API 원본 캐시 | `data/office/raw.db` 약 670MB | DB 에 넣지 않고 GitHub Actions 캐시로 이어 씀 |
| 매일 수집 | Windows 예약 작업 `Boospatch_Office_Daily` 04:00 | GitHub Actions 예약 실행 (`office-daily.yml.draft`). 옮긴 뒤 이 PC 작업은 끔 |

## 예상 용량 (`python -m scripts.office.deploy.migrate_to_supabase --plan`)

| 항목 | 지금 | 1년 뒤 |
| --- | --- | --- |
| DB 전체 (인덱스 포함) | 약 **135MB** | 약 **220MB** (+84MB/년) |
| 그중 생활인구 (격자 주별 합계 9주, 행정동 9주, 4주 평균, 상권값) | 약 32MB | 그대로 (오래된 주는 지움) |
| 그중 상권 매출·점포 (분기마다 쌓임) | 약 50MB | +54MB/년 |
| 그중 지하철 일별·시간대별 | 약 21MB | +26MB/년 |
| 그중 실거래 | 약 13MB | +5MB/년 |
| Storage (건물 사진) | 0 | 사진 1장당 원본 약 2~4MB + 썸네일 2개 약 0.1MB. 1,000장이면 약 3GB |
| Actions 캐시 (raw.db) | 약 670MB | 매칭이 늘면 조금씩 (저장소 캐시 한도 10GB 안) |
| Actions 실행 시간 | 하루 약 7~10분 | 한 달 약 300분 (비공개 저장소 무료 2,000분 안) |

- 생활인구를 SQLite 처럼 "시각마다 한 행"으로 옮기면 `living_grid_w` 하나만 약 280MB 예요. 그래서 시각 24개를 배열 한 행으로 바꿔 옮겨요 (51,513행, 약 21MB)
- Supabase 무료(DB 500MB, Storage 1GB)로 DB 는 2~3년 버텨요. 사진을 많이 올리면 Storage 는 Pro(8GB DB, 100GB Storage)가 필요해요. 요금제는 대표가 정해요

## 옮기는 순서

1. Supabase 프로젝트 정하기 (부스패치봇과 같은 프로젝트에 스키마 `office` 만 추가할지, 따로 만들지)
2. `schema.sql` 적용 (PostGIS 켜기, 표 만들기, 모든 표 RLS 켜고 정책 없음 = service role 만 접근)
3. `migrate_to_supabase.py --apply` 로 데이터 옮기기 (생활인구는 배열로, 좌표는 PostGIS 로) + 사진 파일을 Storage 로
4. 화면 쪽 데이터 계층 바꾸기: 지금 `app/office/_data/*.ts` 는 better-sqlite3 동기 호출이에요. Postgres(서버 전용 `postgres` 또는 `@supabase/supabase-js` RPC)로 바꾸고, 지도 범위 조회는 PostGIS(`ST_Intersects(geom, ST_MakeEnvelope(...))`)로
5. 수집기: Actions 에서 Supabase → 작업용 SQLite 로 받고(`deploy/sync.py --pull`), 수집·계산 뒤 바뀐 표만 다시 올리기(`--push`). 수집기 코드를 크게 고치지 않으려는 방식이에요
6. 같은 화면 검사(`smoke.mjs`, `check_wrap.mjs`, `check_overlap.mjs`)를 Vercel 미리보기 주소로 돌려 비교
7. Actions 켜고, 이 PC 예약 작업 끄기

## 필요한 키 (env 에 없어요, 대표에게 요청)

| 이름 | 쓰는 곳 | 지금 |
| --- | --- | --- |
| `SUPABASE_DB_URL` | 옮기기, Actions 수집, 서버 조회 (Postgres 연결 문자열, 풀러) | 없음 |
| `SUPABASE_SERVICE_ROLE_KEY` | Storage 사진 올리기·서명 URL | 없음 (boospatch-landing `.env.local` 에는 `NEXT_PUBLIC_SUPABASE_URL`, 공개 anon 키만 있어요) |
| `SUPABASE_URL` | Storage | 어느 프로젝트를 쓸지 정해지면 |

키 값은 커밋, 로그, 문서에 남기지 않아요. Vercel 과 GitHub Secrets 에만 넣어요.
