"""숏폼 스튜디오 공통 경로·도구"""
import json, os, subprocess, sys
from pathlib import Path

# Windows 콘솔에서 한글 깨짐 방지
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

sys.path.insert(0, str(Path(__file__).resolve().parent))
import studio_paths as SP   # PC마다 다른 경로 (~/.shortform-studio.json)
ROOT = SP.STUDIO
PROJECTS = ROOT / "프로젝트"
CHARACTERS = ROOT / "캐릭터보관함"
BRANDS = ROOT / "브랜드"
ENGINE = SP.ENGINE
CHROME = SP.CHROME


def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def save(p, data):
    Path(p).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def project_dir(arg: str) -> Path:
    """프로젝트 이름 또는 경로 → 폴더"""
    p = Path(arg)
    if p.exists():
        return p.resolve()
    q = PROJECTS / arg
    if q.exists():
        return q
    hits = sorted(PROJECTS.glob(f"*{arg}*"))
    if len(hits) == 1:
        return hits[0]
    sys.exit(f"프로젝트를 못 찾았어요: {arg}  (후보: {[h.name for h in hits]})")


def probe_dur(path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                       capture_output=True, text=True)
    try:
        return round(float(r.stdout.strip()), 3)
    except ValueError:
        return 0.0
