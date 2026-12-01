#!/bin/bash
# 숏폼 스튜디오 업데이트 (Mac) — 더블클릭
cd "$(dirname "$0")"
for p in /opt/homebrew/bin /usr/local/bin; do [[ -x "$p/brew" ]] && eval "$("$p/brew" shellenv)"; done
git pull && (cd engine && npm ci --no-audit --no-fund)
chmod +x install.sh find_claude.sh *.command 2>/dev/null
echo; echo "업데이트 끝. 실행.command 로 다시 여세요."
read -r -p "Enter 를 누르면 창을 닫아요..." _
