#!/bin/bash
# 숏폼 스튜디오 설치 (Mac) — 설치.command 를 더블클릭하면 이 파일이 실행돼요.
# 이미 설치한 Mac에서 다시 돌려도 괜찮아요 (있는 건 건너뜀).
set -e
REPO="$(cd "$(dirname "$0")" && pwd)"
HOME_DIR="$HOME/.shortform-studio"          # 파이썬 가상환경 등 앱 전용 파일
VENV="$HOME_DIR/venv"
step() { printf "\n\033[36m=== %s ===\033[0m\n" "$1"; }
ok()   { printf "  \033[32m✓ %s\033[0m\n" "$1"; }
warn() { printf "  \033[33m⚠ %s\033[0m\n" "$1"; }
ask()  { local a; read -r -p "  $1 (Y/n) " a; [[ -z "$a" || "$a" =~ ^[Yy] ]]; }

printf "\033[36m숏폼 스튜디오 설치를 시작해요. (처음엔 10~20분 걸릴 수 있어요)\033[0m\n"

# 1. 필요한 프로그램
step "1/7 필요한 프로그램 확인 (Homebrew · Node.js · Python · ffmpeg · Git)"
for p in /opt/homebrew/bin /usr/local/bin; do [[ -x "$p/brew" ]] && eval "$("$p/brew" shellenv)"; done
if ! command -v brew >/dev/null 2>&1; then
  warn "Homebrew(맥용 프로그램 설치 도구)가 없어요."
  if ask "공식 사이트(brew.sh)의 설치 명령으로 Homebrew 를 설치할까요? 맥 비밀번호를 물어봐요."; then
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
    for p in /opt/homebrew/bin /usr/local/bin; do [[ -x "$p/brew" ]] && eval "$("$p/brew" shellenv)"; done
  fi
  command -v brew >/dev/null 2>&1 || { echo "Homebrew 가 있어야 계속할 수 있어요. https://brew.sh 를 보고 설치한 뒤 설치.command 를 다시 실행해 주세요."; exit 1; }
fi
ok "Homebrew 있음"
need=()
command -v node   >/dev/null 2>&1 || need+=(node)
command -v ffmpeg >/dev/null 2>&1 || need+=(ffmpeg)
command -v git    >/dev/null 2>&1 || need+=(git)
brew list python@3.12 >/dev/null 2>&1 || need+=(python@3.12)
if (( ${#need[@]} )); then
  warn "설치해요: ${need[*]}"
  brew install "${need[@]}"
fi
PY312="$(brew --prefix python@3.12)/bin/python3.12"
ok "Node.js $(node -v) · ffmpeg · Git · Python 3.12 있음"

# 2. 파이썬 패키지 (맥은 시스템 파이썬에 바로 못 깔아서 앱 전용 가상환경에 설치)
step "2/7 파이썬 패키지 (받아쓰기 whisper · 무료 목소리 edge-tts 등)"
mkdir -p "$HOME_DIR"
[[ -x "$VENV/bin/python" ]] || "$PY312" -m venv "$VENV"
"$VENV/bin/python" -m pip install --disable-pip-version-check -q --upgrade pip
"$VENV/bin/python" -m pip install --disable-pip-version-check -q openai-whisper edge-tts pillow numpy requests
export PATH="$VENV/bin:$PATH"
ok "파이썬 패키지 설치됨 ($VENV)"

# 3. 렌더 엔진
step "3/7 렌더 엔진 (Remotion) 패키지"
(cd "$REPO/engine" && npm ci --no-audit --no-fund)
ok "엔진 준비됨"

# 4. 데이터 폴더 + 설정 파일
step "4/7 데이터 폴더 (내 프로젝트·소리·보관함이 저장될 곳)"
CFG="$HOME/.shortform-studio.json"
STUDIO=""
[[ -f "$CFG" ]] && STUDIO="$(python -c 'import json,sys; print(json.load(open(sys.argv[1], encoding="utf-8")).get("studio",""))' "$CFG" 2>/dev/null || true)"
if [[ -z "$STUDIO" ]]; then
  DEF="$HOME/Documents/숏폼스튜디오"
  read -r -p "  데이터 폴더 위치 (그냥 Enter = $DEF) " ANS
  STUDIO="${ANS:-$DEF}"
fi
for d in 프로젝트 캐릭터보관함 브랜드 소리/synth 보관함 스킬 휴지통; do mkdir -p "$STUDIO/$d"; done
for f in "$REPO/defaults/브랜드/"*.json; do [[ -e "$f" && ! -e "$STUDIO/브랜드/$(basename "$f")" ]] && cp "$f" "$STUDIO/브랜드/"; done
CHROME=""
for c in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "$HOME/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; do
  [[ -x "$c" ]] && { CHROME="$c"; break; }
done
python - "$CFG" "$STUDIO" "$REPO/engine" "$CHROME" <<'PY'
import json, sys
cfg, studio, engine, chrome = sys.argv[1:5]
open(cfg, "w", encoding="utf-8").write(json.dumps({"studio": studio, "engine": engine, "chrome": chrome}, ensure_ascii=False, indent=2))
PY
ok "데이터 폴더: $STUDIO"
ok "설정 파일: $CFG"
[[ -z "$CHROME" ]] && warn "크롬이 없어요. 렌더할 때 Remotion 이 자기 브라우저를 내려받아 써요 (처음 한 번)."

# 5. 효과음·배경음악 (코드로 합성 — 저작권 걱정 없음)
step "5/7 효과음 · 배경음악 만들기"
TALK="$REPO/skill/scripts/talk"
ls "$STUDIO/소리/synth/"*.wav >/dev/null 2>&1 || python -X utf8 "$TALK/make_sfx.py" "$STUDIO/소리/synth"
ls "$STUDIO/소리/"bgm_* >/dev/null 2>&1 || python -X utf8 "$TALK/make_bgm.py"
ok "소리 준비됨"

# 6. Claude 스킬 연결 (~/.claude/skills/shortform-studio → 이 저장소의 skill 폴더)
step "6/7 Claude 스킬 연결"
SKILLS="$HOME/.claude/skills"; LINK="$SKILLS/shortform-studio"; TARGET="$REPO/skill"
mkdir -p "$SKILLS"
if [[ -L "$LINK" && "$(readlink "$LINK")" == "$TARGET" ]]; then
  ok "이미 연결돼 있어요"
else
  if [[ -e "$LINK" || -L "$LINK" ]]; then
    # 백업은 skills 폴더 밖에 (안에 두면 Claude 가 같은 이름 스킬을 두 개로 읽음)
    BAK="$HOME/.claude/skills-backup/shortform-studio-$(date +%Y%m%d-%H%M%S)"
    mkdir -p "$(dirname "$BAK")"; mv "$LINK" "$BAK"
    warn "예전 스킬 폴더는 $BAK 로 옮겨 뒀어요"
  fi
  ln -s "$TARGET" "$LINK"
  ok "연결함: $LINK → $TARGET"
fi

# 7. 미리보기 파일 + Claude 로그인 확인
step "7/7 마무리 확인"
[[ -f "$REPO/skill/scripts/talk/editor/preview.js" ]] || (cd "$REPO/engine" && npm run -s preview:build)
CLAUDE="$("$REPO/find_claude.sh" || true)"
if [[ -z "$CLAUDE" ]]; then
  warn "Claude 엔진(Claude Code)을 찾지 못했어요."
  if ask "공식 설치 명령(claude.ai/install.sh)으로 Claude Code 를 설치할까요?"; then
    curl -fsSL https://claude.ai/install.sh | bash
    CLAUDE="$("$REPO/find_claude.sh" || true)"
  fi
fi
if [[ -z "$CLAUDE" ]]; then
  warn "Claude 데스크톱 앱(https://claude.ai/download)을 설치하고 로그인한 뒤 설치.command 를 다시 실행해 주세요."
else
  OUT="$("$CLAUDE" -p "OK" --output-format text 2>&1 || true)"
  if grep -qiE "Not logged in|/login" <<<"$OUT"; then
    warn "앱 안 Claude 로그인이 필요해요 → 로그인.command 를 더블클릭해서 /login 해 주세요 (각자 자기 Claude 구독으로)."
  else
    ok "Claude 로그인 확인됨"
  fi
fi

printf "\n\033[32m설치 끝! 실행.command 를 더블클릭하면 숏폼 스튜디오가 열려요 (http://localhost:5178).\033[0m\n"
