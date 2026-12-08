# PR 초안: 오피스/건물 지도 (서울) — `feat/office-building` → `main`

만드는 주소: https://github.com/Boospatchhao/boospatch-landing/compare/main...feat/office-building?expand=1
(이 PC 에 GitHub CLI 가 없어 PR 은 만들지 않았어요. 위 주소에서 아래 본문을 붙여 "Create draft pull request" 로 만들면 돼요. 머지는 대표가 해요.)

---

## 제목

feat(office): 오피스/건물 지도 — 서울 상업용 건물 실거래·추정가·주변 상권 (`/office`)

## 무엇을 넣나요

서울 상업용 건물(근린생활시설, 업무시설, 상가주택, 토지)의 실거래를 지도에서 보는 화면이에요. `NEXT_PUBLIC_FF_OFFICE_MAP` 이 켜져 있을 때만 열려요.

- 지도: 구 → 동 → 필지 3단계, 빠른 필터, 겹칠 때 기본 핀 → 작은 핀 → 묶음 핀
- 건물 상세: 최근 실거래, 추정가(범위와 오차 안내), 임대 시세, 수익률 계산, 건물 정보, 사진 자리 지도
- 주변 상권: 상권 통계, 금융 지점, 지하철, 유동인구 비교
- 관리자: 건물 사진, 임대료 제보 검수·현장조사 입력 (`INTERNAL_ADMIN_TOKEN` 이 있어야 열려요)
- 수집: `scripts/office/` (실거래 → 필지 매칭 → 집계·추정가 → 주변 상권), 매일 04:00 `run_daily`

## 숫자 (2026-12-08)

- 건물 6,302곳, 추정가 6,301곳
- 매칭률(대상 거래): 일반건물 78.7%, 토지 56.1% (재매칭 대기 3,804건이 남아 있어 바뀌어요)
- 매칭 정답률(500건 검사): 일반건물 틀림 0%, 토지 틀림 0.8% (기준 2% 이하)
- 추정가: 가려 놓고 맞히면 중앙값 오차 18.2%, 화면에 나가는 오차 안내 값의 중앙값 11.5%

## 머지 전에 정할 것

1. **이 브랜치는 `redesign/landing-v2` 위에 있어요.** `main` 에 없는 landing-v2 커밋 13개(랜딩 v2 리디자인, 재개발 지도)가 함께 들어와요. landing-v2 를 먼저 머지하거나, 이 PR 의 base 를 `redesign/landing-v2` 로 바꾸는 방법이 있어요
2. 배포 환경(Vercel)에는 SQLite 파일이 없어요. Supabase 로 옮기기 전에는 `/office` 를 켜면 데이터가 비어 보여요 → `NEXT_PUBLIC_FF_OFFICE_MAP` 을 끈 채로 머지하거나, [D] 배포 준비를 마친 뒤 머지
3. 관리자 화면 보호 방법 확정 (progress.md [D])

## 넣지 않은 것

- 로컬 브랜치의 재개발 수집 캐시(388MB)와 그 커밋은 이 브랜치에 없어요. office 커밋만 골라 올렸어요
- `data/office/` (SQLite, 원본 캐시, 백업, 사진)는 gitignore 예요
- 1MB 넘는 파일: `app/redev/_data/zones.json`(5.4MB), `trades.json`(3.2MB) — landing-v2 에 이미 있던 파일. `docs/office-building/shots/13-3/w1440-detail.jpg`(1.2MB) — 검수 캡처

## 확인한 것

- 키 검사: 올린 커밋마다 `.env.local` 값과 키 모양 문자열 0건
- 여정 점검 `scripts/office/smoke.mjs`, 글자 깨짐 `check_wrap.mjs`(1440·768·390·360), 겹침 `check_overlap.mjs`
- 자세한 기록: `docs/office-building/progress.md`

🤖 Generated with [Claude Code](https://claude.com/claude-code)
