#!/bin/bash
# 오피스/건물 미리보기 배포 (2026-12-09). 저장소 폴더 어디서 돌려도 같은 결과가 나오게 한 묶음으로 둔다.
#   bash scripts/office/deploy/preview.sh
# 1) 미리보기로 배포한다 (공개 배포 아님: --target preview)
# 2) 빌드 기록에서 Next.js 로 잡혔는지와 /office 경로가 있는지 확인한다 ("Ready" 만 보고 끝내지 않는다)
# 3) 고정 별칭을 새 배포로 옮기고, 별칭에도 Vercel 로그인 보호가 걸려 있는지 확인한다. 보호가 빠져 있으면 별칭을 지우고 멈춘다
# 프레임워크와 Node 버전은 저장소의 vercel.json, package.json(engines) 이 정한다. 키는 Vercel 프로젝트 환경변수에 있다 (여기에 적지 않는다)
set -u
SCOPE="${VERCEL_SCOPE:-boospatchhaos-projects}"
ALIAS="${OFFICE_PREVIEW_ALIAS:-boospatch-office-preview.vercel.app}"
cd "$(dirname "$0")/../../.." || exit 1
OUT=$(npx vercel deploy --yes --target preview --scope "$SCOPE" 2>&1)
URL=$(echo "$OUT" | grep -oE "https://[a-z0-9-]+-${SCOPE}\.vercel\.app" | head -1)
[ -z "$URL" ] && { echo "배포 주소를 못 찾았어요"; echo "$OUT" | tail -5; exit 1; }
LOG=$(npx vercel inspect "${URL#https://}" --logs --scope "$SCOPE" 2>&1)
echo "$LOG" | grep -q "Detected Next.js version" || { echo "Next.js 로 빌드되지 않았어요: $URL"; exit 1; }
echo "$LOG" | grep -q "/office/\[\[" || { echo "/office 경로가 빌드에 없어요: $URL"; exit 1; }
echo "$LOG" | grep -E "Detected Next.js version|Node.js|engines" | sed 's/^[^ ]* *//' | head -3
npx vercel alias set "${URL#https://}" "$ALIAS" --scope "$SCOPE" >/dev/null 2>&1 || { echo "별칭을 옮기지 못했어요: $ALIAS"; exit 1; }
CODE=$(curl -s -o /dev/null -w "%{http_code}" "https://$ALIAS/office")
if [ "$CODE" != "302" ] && [ "$CODE" != "401" ]; then
  npx vercel alias rm "$ALIAS" --yes --scope "$SCOPE" >/dev/null 2>&1
  echo "별칭에 로그인 보호가 걸려 있지 않아요 (응답 $CODE). 별칭을 지웠어요: $ALIAS"; exit 1
fi
echo "배포: $URL"
echo "고정 주소: https://$ALIAS/office (로그인 보호 응답 $CODE)"
