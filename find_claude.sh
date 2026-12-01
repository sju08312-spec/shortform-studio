#!/bin/bash
# Mac 에서 Claude 엔진(claude) 위치를 찾아 한 줄로 출력 (없으면 아무것도 안 나오고 실패)
# 순서: Claude 데스크톱 앱 안의 것(가장 최근) → 따로 설치한 claude → PATH
best=""; bestT=0
while IFS= read -r -d '' f; do
  t=$(stat -f %m "$f" 2>/dev/null || echo 0)
  (( t > bestT )) && { best="$f"; bestT=$t; }
done < <(find "$HOME/Library/Application Support" -maxdepth 6 -path "*/Claude*/claude-code/*" -name claude -type f -perm -u+x -print0 2>/dev/null)
[[ -n "$best" ]] && { echo "$best"; exit 0; }
for f in "$HOME/.local/bin/claude" "$HOME/.claude/local/claude" /opt/homebrew/bin/claude /usr/local/bin/claude; do
  [[ -x "$f" ]] && { echo "$f"; exit 0; }
done
command -v claude 2>/dev/null && exit 0
exit 1
