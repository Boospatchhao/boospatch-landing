# 부스패치 랜딩페이지 — 페이지별 기획서

> 노션 붙여넣기용 / 음슴체 / 2026-04-27 기준

## 페이지 구성 (9탭)
| # | 탭 | hash | 컴포넌트 | 데이터 상태 |
|---|----|------|----------|------------|
| 1 | [시황](./01_시황.md) | `#market` | Tab0Market | 실 데이터 (KB) |
| 2 | [현장지수](./02_현장지수.md) | `#field-index` | Tab1FieldIndex | Mock |
| 3 | [리딩단지](./03_리딩단지.md) | `#leading` | Tab3Leading | 실 데이터 (단지 DB) |
| 4 | [급지표](./04_급지표.md) | `#grade` | Tab5Grade | Mock |
| 5 | [평형갭](./05_평형갭.md) | `#gap` | Tab6Gap | 실 데이터 (단지 DB) |
| 6 | [거래량](./06_거래량.md) | `#volume` | Tab8Volume | Mock |
| 7 | [실거래 분석](./07_실거래분석.md) | `#daily` | Tab9DailyTrades | 실 데이터 (실거래) |
| 8 | [청약 분석](./08_청약분석.md) | `#subscription` | Tab7Apt | Mock |
| 9 | [단지 비교](./09_단지비교.md) | `#compare` | TabCompare | 실 데이터 (단지 DB) |

## 데이터 스택 요약
- **단지 데이터**: SQLite (`data/danji/danji.db`) — 추후 Turso(libsql) 전환 예정.
- **KB 시계열**: SQLite (`data/kb/kb_index.db`).
- **실거래/반등**: MotherDuck `realty` (cloud DuckDB) → Python export로 JSON 스냅샷.
- **Mock**: `lib/mock/tab{N}.ts` — 실 데이터 연동 시 API route만 교체.

## 디자인 토큰
- 컬러: `--bp-primary` (#06b281 그린) / `--bp-red-500` (#ec432c) / `--bp-gray-*`.
- 폰트: Pretendard Variable.
- 브레이크포인트: 768px (mobile-first).
- 자세한 토큰은 `app/globals.css` 참조.

## 라우팅 규칙
- 단일 페이지(SPA) 내 9개 탭 — URL hash로 동기화.
- hash 변경은 `history.pushState`로 스크롤 방지 처리.
- 단지 상세는 외부 도메인 `https://www.boospatch.com/danji/{naverId}`로 이동.
