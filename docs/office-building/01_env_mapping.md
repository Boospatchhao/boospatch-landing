# 01. 환경변수 연결 표

조사일 2026-12-04. 값은 적지 않아요. 이 프로젝트의 env 파일은 `boospatch-landing/.env.local`이고(기존 코드가 쓰는 이름), 필요한 변수는 이미 이 파일에 있어서 다른 폴더에서 복사한 값은 없어요. `.gitignore`에 `.env*`가 들어 있어요.

## 용도별 연결

| 용도 | 변수 이름 | 찾은 파일 | 쓰이는 코드 위치 | 브라우저 노출 | 호출 확인 |
| --- | --- | --- | --- | --- | --- |
| 지도 SDK | `NEXT_PUBLIC_NAVER_MAP_CLIENT_ID` | `boospatch-landing/.env.local` | `app/redev/_lib/naverMap.ts:15-41`, `components/NaverMap.tsx:20-49` | 공개 키 | 성공 (maps.js 200) |
| 주소, 장소 검색 | `VWORLD_API_KEY` | `boospatch-landing/.env.local` | `app/redev/_data/bldrgst.ts:87-111` (지오코더), `scripts/redev/ingest_seoul_zones.py:392-405` | 서버만 | 성공 (주소 좌표 변환, 장소 검색 "강남역") |
| 국토교통부 실거래가 | `RTMS_API_KEY` | `boospatch-landing/.env.local` | `scripts/redev/ingest_trades.py:52-77`, `ingest_rents.py:52-58` | 서버만 | 성공 (상업업무용 NrgTrade, 토지 LandTrade 둘 다 000 OK) |
| 건축물대장 | `BLDRGST_API_KEY` | `boospatch-landing/.env.local` | `app/redev/_data/bldrgst.ts:18-31`, `scripts/redev/_ledger_db.py:72-74` | 서버만 | 성공 (표제부, 층별개요, 총괄표제부) |
| 토지 정보 | `VWORLD_API_KEY` | `boospatch-landing/.env.local` | `scripts/redev/enrich_official_price_house.py:47` (개별공시지가) | 서버만 | 성공 (용도지역 getLandUseAttr, 개별공시지가, 필지 도형 LP_PA_CBND_BUBUN) |
| 필지 도형 (기존 방식) | 키 없음 | | `scripts/redev/ingest_trades.py:79-164` (서울 UPIS) | | 기존 수집기에서 사용 중 |
| 한국부동산원 통계 | **못 찾음** | | 호출 코드 없음 | | 확인 불가 |
| 소상공인 상가정보 | `DATA_GO_KR_KEY` | `boospatch-landing/.env.local` | `docs/redev-handoff.md:13-21` (공공데이터포털 공용 키) | 서버만 | **실패** (403 등록되지 않은 서비스키. 이 서비스 활용신청이 안 돼 있어요) |
| DB 접속 정보 | 없음 (로컬 SQLite 파일) | | `lib/db/danji.ts:6-14` | | 해당 없음 |

- `RTMS_API_KEY`, `BLDRGST_API_KEY`, `DATA_GO_KR_KEY`는 같은 공공데이터포털 키예요.
- 지하철역 이름 검색에 쓸 수 있는 `SEOUL_OPENAPI_KEY`도 같은 파일에 있고 호출이 돼요 (INFO-000).
- 운영용과 개발용 키는 나뉘어 있지 않아요. 운영 DB도 없어요.

## 새로 넣는 변수

| 변수 이름 | 설명 |
| --- | --- |
| `NEXT_PUBLIC_FF_OFFICE_MAP` | 오피스/건물 메뉴 노출 플래그 (기존 `NEXT_PUBLIC_FF_REDEV_MAP`과 같은 방식). 키가 아니에요 |

## 못 찾은 키 (질문 목록)

| 용도 | 상태 | 그동안 |
| --- | --- | --- |
| 한국부동산원 통계 (공실률) | env 파일 15곳 어디에도 없음 | 공실률은 빈 값, 화면은 "조사 전" |
| 소상공인 상가정보 (층별 업종) | 키는 있으나 서비스 미등록 | 층별 업종 블록 숨김 |

## 조사한 env 파일

`.env`, `Boospatch Analysis (1)/.env.local`, `Boospatch Analysis (1)/backend/.env`, `boospatch-ai-broker/.env`, `boospatch-bubble-map/.env.local`, `boospatch-landing/.env.local`, `boospatch-report/.env`, `boospatch-sns-app/.env.local`, `property-tax/.env.local`, `realestate-chatbot/backend/.env`, `realty-shorts/.env`, `madaeri-reels/.env`, `0. Grafana/athena_query.env`, 그리고 각 `.env.example`. 기존 파일은 읽기만 했어요.

## 주의

`1. Commercials from Kakaomap/` 아래 파이썬 세 파일(`kakao_local_category_search.py:16`, `kakao_local_search.py:20`, `kakao_unified_collect.py:16`)에 카카오 REST 키가 소스에 직접 적혀 있어요. env 변수가 아니라서 이번 작업에는 쓰지 않았어요.

## 12장(주변 상권) 추가 키 — 2026-12-07

| 용도 | 변수 이름 | 찾은 파일 | 쓰이는 코드 위치 | 브라우저 노출 | 호출 확인 |
| --- | --- | --- | --- | --- | --- |
| 서울 열린데이터광장 (상권분석서비스, 생활인구, 지하철 승하차) | `SEOUL_OPENAPI_KEY` | `boospatch-landing/.env.local` | `scripts/office/_area_db.py`, `app/office/_data/geosearch.ts` | 서버만 | 성공 (12개 서비스 전부) |
| 카카오 로컬 API | `KAKAO_REST_API_KEY` | `1. Commercials from Kakaomap/kakao_*.py` 에 소스로 적혀 있던 값을 `boospatch-landing/.env.local` 로 옮김 (2026-12-07, 대표 지시) | `app/office/_data/kakao.ts` | 서버만 | 성공 (카테고리 BK9, 키워드 검색) |
| 카카오 JavaScript 키 | 필요 없음 | | 기존 지도가 네이버 지도라 그대로 써요 | | |

- 카카오 REST 키는 env 파일에는 없었고 기존 카카오 수집 스크립트 세 파일에 같은 값이 소스로 적혀 있었어요. 대표 지시로 그 값을 `.env.local` 의 `KAKAO_REST_API_KEY` 로 옮겼어요. 원본 파일은 고치지 않았어요. 소스에 적힌 키는 env 로 옮기고 지우는 것을 권해요.
- 화면 상태만 확인하려면 `OFFICE_FINANCE_FIXTURE=1 npx next start -p 3101` (가짜 지점, 실데이터 아님).

### 확인한 서울 열린데이터광장 서비스 이름

| 데이터 | 서비스 이름 | 비고 |
| --- | --- | --- |
| 상권 영역 | `TbgisTrdarRelm` | 도형 없음. 중심 좌표(EPSG:5181)와 면적만 |
| 점포 | `VwsmTrdarStorQq` | 분기 조건 가능 |
| 추정매출 | `VwsmTrdarSelngQq` | 분기 조건 가능 |
| 길단위인구 | `VwsmTrdarFlpopQq` | 분기 조건 가능 |
| 직장인구 | `VwsmTrdarWrcPopltnQq` | 분기 조건이 듣지 않아 전부 읽음. 최신이 2025년 1분기 |
| 소득소비 | `trdarNcmCnsmp` | 지출 항목만 옴. 월평균 소득 항목 없음 |
| 상권변화지표 | `VwsmTrdarIxQq` | 분기 조건 가능 |
| 생활인구 250m 격자 | `Se250MSpopLocalResd` | 4일 전 하루 치만. 조건 없음. 하루 254,301건. 지난 날은 데이터셋 페이지 zip (`datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do`, 일별 seq=YYMMDD, 월별 seq=YYMM) |
| 생활인구 행정동 | `Spop250mLocalResdDong` | 최근 2개월. 날짜 조건 가능 |
| 지하철 일별 | `CardSubwayStatsNew` | 날짜 조건. 2026-03-01 부터 옴 |
| 지하철 시간대별 | `CardSubwayTime` | 연월 조건. 달 합계(평일·주말 구분 없음) |
| 역 좌표 | `subwayStationMaster` | |

| `R_ONE_API_KEY` | 한국부동산원 R-ONE 통계 Open API (상업용부동산 임대동향조사 층별 임대료, 13-6) | 없음. www.reb.or.kr/r-one 에서 무료 발급 | `scripts/office/ingest_public_rent.py` |
