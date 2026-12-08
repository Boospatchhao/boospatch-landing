# PR 초안: 오피스/건물 지도 (서울) — `feat/office-building` → `main`

만드는 주소: https://github.com/Boospatchhao/boospatch-landing/compare/main...feat/office-building?expand=1
(PR 은 landing-v2 가 main 에 머지된 뒤 대표가 웹에서 만들어요. base 는 `main`, 아래 본문을 붙이면 돼요.)

---

## 제목

feat(office): 오피스/건물 지도 — 서울 상업용 건물 실거래·추정가·주변 상권 (`/office`)

## 무엇을 넣나요

서울 상업용 건물(근린생활시설, 업무시설, 상가주택, 토지)의 실거래를 지도에서 보는 화면이에요. `NEXT_PUBLIC_FF_OFFICE_MAP` 이 켜져 있을 때만 열려요.

- 지도: 구 → 동 → 필지 3단계, 빠른 필터, 겹칠 때 기본 핀 → 작은 핀 → 묶음 핀
- 건물 상세: 최근 실거래, 추정가(범위와 오차 안내), 임대 시세, 수익률 계산, 건물 정보, 사진 자리 지도
- 주변 상권: 상권 통계, 금융 지점, 지하철, 유동인구 비교
- 관리자: 건물 사진, 임대료 제보 검수·현장조사 입력 (토큰 로그인 + 접속 IP 제한 + 5회 실패 시 15분 잠금)
- 수집: `scripts/office/` (실거래 → 필지 매칭 → 집계·추정가 → 주변 상권), 매일 04:00 `run_daily`

## 숫자 (2026-12-08)

- 건물 6,302곳, 추정가 6,301곳
- 매칭률(대상 거래): 일반건물 78.7%, 토지 56.1% (재매칭 대기 3,804건이 남아 있어 바뀌어요)
- 매칭 정답률(500건 검사): 일반건물 틀림 0%, 토지 틀림 0.8% (기준 2% 이하)
- 추정가: 가려 놓고 맞히면 중앙값 오차 18.2%, 화면에 나가는 오차 안내 값의 중앙값 11.5%

## 머지 순서 (2026-12-08 대표 결정)

1. `redesign/landing-v2` 를 `main` 에 먼저 머지해요
2. 그 뒤 이 PR 을 `main` 기준으로 올려요. landing-v2 가 들어간 뒤에는 이 PR 에 오피스/건물 커밋만 보여요 (지금 기준 44개, 파일은 `app/office`, `app/api/office`, `scripts/office`, `docs/office-building` 과 공용 파일 몇 개)
3. landing-v2 를 squash 로 머지하면 이 브랜치와 충돌이 날 수 있어요. 그때는 알려 주시면 `main` 위로 다시 올려 둘게요 (merge commit 으로 머지하면 그대로 돼요)

## 머지 전에 확인할 것

1. 배포 환경(Vercel)에는 SQLite 파일이 없어요. Supabase 로 옮기기 전에는 `/office` 를 켜면 데이터가 비어 보여요 → `NEXT_PUBLIC_FF_OFFICE_MAP` 을 끈 채로 머지하거나, Supabase 이관을 마친 뒤 머지
2. 관리자 화면: `INTERNAL_ADMIN_TOKEN`, `ADMIN_ALLOWED_IPS` 를 Vercel 에 넣어야 열려요. `ADMIN_ALLOWED_IPS` 가 비어 있으면 밖에서는 못 들어와요
3. 추정가의 "토지로 신고된 거래를 지난 거래로 쓰기"는 확인 대기 중인 플래그예요 (progress.md '추정가 변경 검증')

## 넣지 않은 것

- 로컬 브랜치의 재개발 수집 캐시(388MB)와 그 커밋은 이 브랜치에 없어요. office 커밋만 골라 올렸어요
- `data/office/` (SQLite, 원본 캐시, 백업, 사진)는 gitignore 예요
- 1MB 넘는 파일: `docs/office-building/shots/13-3/w1440-detail.jpg`(1.2MB) — 검수 캡처. (재개발 JSON 2개는 landing-v2 쪽 파일이라 이 PR 에는 안 보여요)

## 확인한 것

- 키 검사: 올린 커밋마다 `.env.local` 값과 키 모양 문자열 0건
- 여정 점검 `scripts/office/smoke.mjs`, 글자 깨짐 `check_wrap.mjs`(1440·768·390·360), 겹침 `check_overlap.mjs`
- 자세한 기록: `docs/office-building/progress.md`

🤖 Generated with [Claude Code](https://claude.com/claude-code)
