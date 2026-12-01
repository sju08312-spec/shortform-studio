#!/bin/bash
# 숏폼 스튜디오 열기 (Mac) — 더블클릭. 이 창을 닫으면 앱도 꺼져요.
cd "$(dirname "$0")"
for p in /opt/homebrew/bin /usr/local/bin; do [[ -x "$p/brew" ]] && eval "$("$p/brew" shellenv)"; done
export PATH="$HOME/.shortform-studio/venv/bin:$PATH"
echo "숏폼 스튜디오를 여는 중이에요... (이 창을 닫으면 앱도 꺼져요)"
(sleep 2; open "http://localhost:5178") &
node "skill/scripts/talk/editor/server.mjs"
read -r -p "Enter 를 누르면 창을 닫아요..." _
