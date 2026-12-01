#!/bin/bash
# 숏폼 스튜디오 앱 안 Claude 로그인 (Mac, 처음 한 번만) — 더블클릭
cd "$(dirname "$0")"
echo
echo " 숏폼 스튜디오 앱 안의 Claude 로그인 창이에요. (처음 한 번만 하면 돼요)"
echo
echo "  1. 글자 색 고르기 화면이 나오면 그냥 Enter"
echo "  2. 로그인 방법에서 \"Claude account with subscription\" 고르고 Enter"
echo "  3. 브라우저가 열리면 로그인 - 승인. 코드가 나오면 이 창에 붙여넣기(Cmd+V) - Enter"
echo "  4. \"Login successful\" 이 보이면 끝. /exit 입력 후 Enter 로 닫기"
echo
read -r -p "준비되면 Enter..." _
CLAUDE="$(bash ./find_claude.sh)"
if [[ -z "$CLAUDE" ]]; then
  echo "Claude 엔진을 못 찾았어요. Claude 데스크톱 앱(https://claude.ai/download)을 설치했는지, 설치.command 를 끝까지 했는지 확인해 주세요."
else
  "$CLAUDE"
fi
echo; read -r -p "Enter 를 누르면 창을 닫아요..." _
