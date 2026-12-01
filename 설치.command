#!/bin/bash
# 숏폼 스튜디오 설치 (Mac) — 더블클릭
cd "$(dirname "$0")"
chmod +x install.sh find_claude.sh *.command 2>/dev/null
bash ./install.sh
echo; read -r -p "Enter 를 누르면 창을 닫아요..." _
