"""PC마다 다른 경로를 한 곳에서 — ~/.shortform-studio.json (설치 프로그램이 만들어 줌)
{
  "studio": "C:/Users/<나>/Documents/숏폼스튜디오",   // 프로젝트·소리·보관함 등 데이터 폴더 (Mac: /Users/<나>/Documents/숏폼스튜디오)
  "engine": "C:/.../shortform-studio-app/engine",     // Remotion 렌더 엔진 폴더
  "chrome": "C:/Program Files/Google/Chrome/Application/chrome.exe"
}
환경변수 SHORTFORM_ROOT / SHORTFORM_ENGINE / SHORTFORM_CHROME 가 있으면 그게 먼저.
"""
import json, os
from pathlib import Path

CONFIG = Path.home() / ".shortform-studio.json"
_cfg = {}
try:
    _cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
except Exception:
    pass

_here = Path(__file__).resolve().parent              # …/skill/scripts
_repo_engine = _here.parent.parent / "engine"         # 저장소 안의 engine 폴더 (있으면)


def _chrome():
    for c in [os.environ.get("SHORTFORM_CHROME"), _cfg.get("chrome"),
              r"C:/Program Files/Google/Chrome/Application/chrome.exe",
              r"C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
              os.path.expandvars(r"%LOCALAPPDATA%/Google/Chrome/Application/chrome.exe"),
              "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",   # Mac
              str(Path.home() / "Applications/Google Chrome.app/Contents/MacOS/Google Chrome")]:
        if c and Path(c).exists():
            return str(c).replace("\\", "/")
    return ""   # 없으면 Remotion 이 자기 브라우저를 받아서 씀


STUDIO = Path(os.environ.get("SHORTFORM_ROOT") or _cfg.get("studio") or (Path.home() / "Documents" / "숏폼스튜디오"))
ENGINE = Path(os.environ.get("SHORTFORM_ENGINE") or _cfg.get("engine") or _repo_engine)
CHROME = _chrome()
PROJECTS = STUDIO / "프로젝트"
CHARACTERS = STUDIO / "캐릭터보관함"
BRANDS = STUDIO / "브랜드"
SOUND = STUDIO / "소리"
LIBRARY = STUDIO / "보관함"


def chrome_args():
    """렌더 명령에 붙일 크롬 옵션 (크롬이 없으면 빈 목록)"""
    return [f"--browser-executable={CHROME}", "--chrome-mode=chrome-for-testing"] if CHROME else []
