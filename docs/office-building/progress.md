# 오피스/건물 지도 진행 기록

## 단계 0. 조사와 준비 (2026-12-04)

### 한 일
- 기획서를 `docs/office-building/spec.md`로 내보냄. 디자인 캔버스 24장과 토큰을 `docs/office-building/canvas/`에 내려받음
- 기존 코드 조사: `00_existing_code_survey.md`
- env 조사와 연결 표: `01_env_mapping.md`. 필요한 변수가 이미 `boospatch-landing/.env.local`에 있어 복사한 값 없음
- 작업 브랜치 `feat/office-building` (`redesign/landing-v2`에서 분기)

### 확인한 것
- 키 호출: 지도 SDK, VWorld(주소, 장소, 용도지역, 공시지가, 필지 도형), 실거래(상업업무용, 토지), 건축물대장(표제부, 층별개요) 성공. 소상공인 상가정보 실패(서비스 미등록). 한국부동산원 키 없음
- 기존 빌드: `npm run typecheck` 통과, `npm run build` 통과 (브랜치를 만든 직후, 코드 변경 전)
- 강남구 2026년 9월 실거래 표본: 상업업무용 65건(일반 13, 집합 52), 토지 230건. 일반과 토지는 지번이 가려져 있음

### 남은 질문
`00_existing_code_survey.md`의 Q1 ~ Q10. 답이 없으면 표의 기본값으로 진행
