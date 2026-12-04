# 00. 기존 코드 조사 결과

조사일 2026-12-04 · 대상 `Cursor AI 코드` 폴더 전체 (node_modules, .git, 빌드 결과 제외) · 기획서 5장 조사 표

## 결론 먼저

- 새 메뉴는 **boospatch-landing** 안에 넣어요. 네이버 지도, 실거래·건축물대장·VWorld 수집기, 공공 API 키가 전부 여기 있어요.
- 필요한 키 8종 중 6종은 이미 `boospatch-landing/.env.local`에 있고 호출도 돼요. **한국부동산원 통계 키는 없고, 소상공인 상가정보는 키가 서비스에 등록돼 있지 않아요** (`01_env_mapping.md`).
- **실거래 원본에 일반건물과 토지의 지번이 가려져 있어요** (`6**`, `1***`). 건물 핀을 찍으려면 동 + 가려진 지번 + 대지면적 + 연면적 + 준공연도로 건축물대장과 맞춰서 필지를 찾아야 해요. 기획서에 없는 작업이라 아래 "기획서와 다른 점"에 적었어요.

## 조사 표

| 조사 항목 | 확인한 것 | 근거 |
| --- | --- | --- |
| 프레임워크와 버전 | Next.js 16.2.3 (App Router, `next dev --webpack`), React 19.2.4, Tailwind v4, TypeScript 5. 백엔드는 Next API 라우트(`runtime='nodejs'`) + 파이썬 수집 스크립트. 패키지 매니저 npm. `AGENTS.md`가 "이 Next.js는 학습 데이터와 다르다, `node_modules/next/dist/docs/`를 먼저 읽어라"고 지시 | `package.json`, `AGENTS.md` |
| 폴더 구조와 라우팅 | `app/map`(재개발 통합 지도), `app/redev`(`_components`, `_data`, `_lib`), `app/api/redev/*`. 전역 헤더는 없고 랜딩 헤더는 `components/landing/LandingApp.tsx:28-73`의 지역 `Header()`. 재개발 링크는 `FF_REDEV_MAP` 플래그로 켜요(:65-70). 새 링크 "오피스/건물"은 그 옆에 들어가요 | `app/layout.tsx`, `LandingApp.tsx` |
| 지도 | 네이버 지도 JS v3. 로더 `app/redev/_lib/naverMap.ts:15-41`(문서당 한 번, `ncpKeyId` 먼저, `ncpClientId` 폴백). 폴리곤 `naver.maps.Polygon`, 라벨은 HTML 아이콘 Marker(`RedevMap.tsx:268-301`), 이동 멈춤 뒤 조회는 `idle` + 타이머(:214-223), 줌 규칙은 상수 파일(`constants.internal.ts:133-177`). 구/동/핀 3단 전환과 단일 OverlayView 핀 레이어는 `boospatch-bubble-map/src/lib/v3/map/pins.ts:247-286`, `PinLayer.ts:39`에 있어요 (다른 앱이라 패턴만 참고) | 왼쪽 경로 |
| 데이터 | 런타임은 전부 **로컬 SQLite 파일을 better-sqlite3 읽기 전용**으로 열어요 (`lib/db/danji.ts`, `app/redev/_data/*.ts`). MotherDuck·Turso는 오프라인 빌드 스크립트만 써요. ORM 없음, `prepare().all()` 직접 쿼리. 사용자 쓰기는 `data/alerts/alerts.db` 같은 별도 파일. **상업용 실거래 테이블과 서울 전역 건축물대장 테이블은 없어요** (`data/internal/bldrgst.db`는 재개발 구역 필지만 17,703건). MotherDuck `realty`에도 아파트 실거래뿐이에요 | `lib/db/`, `data/` |
| 외부 API | 실거래: `scripts/redev/ingest_trades.py`(RTMS, 토지 LandTrade 포함, XML 파싱). 건축물대장: `app/redev/_data/bldrgst.ts`(TS, 초당 2회 제한, 30일 파일 캐시) + `scripts/redev/_ledger_db.py`(원본 캐시 DB). VWorld: 지오코더, 공시가격·개별공시지가(`ned/data`, Referer 필요). 필지 도형: 서울 UPIS `LP_PA_CBND`(키 없음, `ingest_trades.py:79-164`). 공통 HTTP: `scripts/redev/_api.py`(재시도, 일일 호출 수 기록, 한도 초과 예외). **없는 것**: 상업업무용 실거래(NrgTrade) 호출 코드, 층별개요(getBrFlrOulnInfo), 용도지역 조회, 주소·장소 검색 API 라우트, 부동산원·소상공인 호출 코드 | 왼쪽 경로 |
| 디자인 시스템 | `app/globals.css`에는 V2 토큰이 없어요(옛 `--color-*`, `--bp-*`). V2(shadcn 이름) 토큰은 `app/redev/redev.css`가 `.redev-root` 범위로 일부만 복사해 써요. 캔버스가 쓰는 전체 토큰(`--background`, `--border`, `--text-sm`, `--space-*`, `--radius-*`, emerald·blue·amber·rose 100~900)은 캔버스의 `tokens/*.css`와 `fig-tokens.css`에 있어요. **lucide-react는 설치돼 있지 않고** `CLAUDE.md`는 "설치 전까지 인라인 SVG"라고 적어요 | `globals.css`, `redev.css`, `docs/office-building/canvas/tokens/` |
| 환경변수 | `01_env_mapping.md` | |
| 배포와 테스트 | `npm run lint`(eslint flat), `npm run typecheck`(tsc), `npm run build`(prebuild로 `check_internal_isolation.mjs`), 테스트는 `node --test`로 `.test.mjs`가 `.ts`를 직접 import. 금지어 검사 `scripts/redev/check_copy.mjs`는 `ROOTS`에 폴더를 넣어야 돌아요. 배포는 아직 안 해요(내부 개발, `docs/redev-handoff.md:410`). 로그인 없음(관리자 토큰만), 관심 목록은 localStorage(`ZoneHeader.tsx:26-35`), 기기 식별값 `app/redev/_lib/device.ts` | `package.json` |

## 그대로 가져다 쓰는 것

| 용도 | 기존 모듈 |
| --- | --- |
| 지도 SDK 불러오기 | `app/redev/_lib/naverMap.ts` |
| URL 쿼리 상태 | `app/redev/_lib/useUrlFilter.ts`의 `useUrlQuery()` |
| 공공 API 호출(재시도, 한도) | `scripts/redev/_api.py` |
| 원본 응답 캐시 | `scripts/redev/_ledger_db.py`의 `raw` 테이블 방식 (호출 한도가 있는 API 응답을 저장해 두고 다시 씀) |
| 실거래 수집 뼈대 | `scripts/redev/ingest_trades.py`의 `rtms()` |
| 필지 도형 | UPIS `LP_PA_CBND` (`parcels_in_bbox`) |
| 기기 식별값 | `app/redev/_lib/device.ts` |
| 억·평 표기 | `app/redev/_lib/format.ts`를 참고하되, 기획서 3-6의 형식(1.19억, 8,620만)이 달라서 `app/office/_lib/format.ts`를 따로 둬요 |
| 테스트 방식 | `node --test` + `.test.mjs` |

## 이번 개발에서 정한 구조 (기존 방식 그대로)

- 화면 `app/office/`(`/office`, `/office/b/[id]`), API `app/api/office/*`, 문구는 `app/office/_lib/labels.ui.ts` 한 곳, 줌 값과 종류별 색 연결은 `app/office/_lib/constants.ts` 한 곳.
- DB는 새 SQLite 파일 두 개. `data/office/office.db`(수집 결과, 런타임 읽기 전용, 범위 조회는 SQLite R-Tree), `data/office/office_user.db`(제보, 조사 요청 쓰기). 기존 테이블과 파일은 건드리지 않아요.
- 수집기는 `scripts/office/*.py`. 원본 응답은 `data/office/raw.db`에 저장해 다시 써요.
- 토큰은 `app/office/office.css`에 `.office-root` 범위로 V2 토큰을 넣어요 (`redev.css`와 같은 방식). 임의 hex 없음.
- 아이콘은 lucide의 SVG 경로를 인라인으로 써요 (캔버스가 내보낸 것과 같은 경로, 새 의존성 없음).
- 검색은 서버에서 VWorld 검색 API(주소, 장소)를 불러요. 카카오·네이버 검색 키는 env에 없어요.
- 메뉴 노출은 기존 방식대로 플래그 `NEXT_PUBLIC_FF_OFFICE_MAP`.

## 기획서와 다른 점, 확인이 필요한 것

| 번호 | 내용 | 답이 없을 때 기본값 |
| --- | --- | --- |
| Q1 | **일반건물·토지 실거래의 지번이 가려져 있어요.** 강남구 2026년 9월 기준 상업업무용 65건 중 일반 13건은 전부 `6**` 형태, 집합 52건(구분상가 호 단위)만 지번이 온전해요. 토지 230건은 전부 가려져 있어요 | 일반건물은 동 + 지번 자릿수와 앞자리 + 대지면적 + 연면적 + 준공연도로 건축물대장과 맞추고, **후보가 정확히 1곳일 때만** 핀을 찍어요. 못 맞춘 거래는 동·구 집계에만 넣고, 맞춘 비율을 progress.md에 적어요 |
| Q2 | 집합건물(구분상가, 오피스 호실) 거래를 건물 핀에 넣을지. 건물 한 동 값이 아니라 한 호 값이라 핀에 "92억" 대신 "9.2억"이 섞여요 | 첫 출시에서는 **일반건물 통매매만** 핀과 평당가 집계에 써요. 집합 거래는 수집만 해 둬요 |
| Q3 | 토지 거래는 대지면적만 있어서 맞출 단서가 지번 앞자리 + 면적 + 지목 + 용도지역뿐이에요 | 같은 방식으로 맞추되 지목이 "대"인 것만, 후보 1곳일 때만 핀 |
| Q4 | 한국부동산원 통계 키가 없어요 (공실률) | 공실률은 빈 값으로 두고 "조사 전"으로 표시. 건물 전체 임대 수입은 공실 반영 없이 계산하지 않고, 임대 데이터 자체가 없으니(11장 7번) 함께 빈 값 |
| Q5 | 소상공인 상가정보는 지금 키로 "등록되지 않은 서비스키"가 나와요. data.go.kr에서 활용신청이 필요해요 | 층별 업종 블록을 숨겨요. 카카오 장소 DB(`category_places.db`)는 층 정보가 없어서 대신 쓰지 않아요 |
| Q6 | `1. Commercials from Kakaomap/*.py` 세 파일에 카카오 REST 키가 소스에 그대로 적혀 있어요 | 이번 작업에서는 읽기만 하고 쓰지 않아요. 키를 env로 옮기고 재발급하는 것을 권해요 |
| Q7 | 로그인이 boospatch-landing에 없어요 (11장 10번의 "기존 로그인") | 관심 건물은 기기 저장만. `favorite` 테이블과 `/favorites` API는 만들지 않아요 |
| Q8 | 추정가 기존 로직 없음 (11장 5번) | 4-3의 토지 + 건물 방식. 건축비와 잔가율 값은 근거와 함께 상수 파일에 두고 progress.md에 적어요 |
| Q9 | 구·동 경계 도형이 없어요 (통계청 2018 시군구 도형만 있음) | 말풍선은 경계 없이 중심 좌표만 써요. 동 중심은 그 동 건물 좌표의 중앙값 |
| Q10 | 현장조사 임대료 데이터 없음 (11장 7번) | `rent_survey`를 비워 두고 전 지역 "조사 전". 화면은 C-7 상태가 기본이고, C-5·C-6 상태는 테스트용 픽스처로만 확인해요 |
