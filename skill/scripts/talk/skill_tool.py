"""숏폼 스튜디오 앱의 '🧩 스킬' 칸용 도우미 — .skill(zip) 파일 살펴보기·설치, 설치된 스킬 목록
사용:
  python skill_tool.py list <스킬파일 폴더> [<폴더> …]     → JSON: 파일들 + 설치된 스킬
  python skill_tool.py install <파일.skill> [--overwrite]  → ~/.claude/skills/<이름>/ 에 풀기
설치는 압축 안 맨 위 폴더 이름(= 스킬 이름) 그대로. 경로 탈출(../)·절대경로가 든 파일은 거부.
"""
import json, re, shutil, sys, zipfile
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

SKILLS = Path.home() / ".claude" / "skills"
PROTECTED = {"shortform-studio", "ego-browser", "synced"}   # 앱·브라우저가 쓰는 것 — 앱에서 지우지 못하게


def front(md: str):
    """SKILL.md 앞머리(--- … ---)에서 name·description"""
    m = re.match(r"^---\s*\n(.*?)\n---", md, re.S)
    head = m.group(1) if m else ""
    def get(k):
        mm = re.search(rf"^{k}:\s*(.*)$", head, re.M)
        return mm.group(1).strip().strip('"') if mm else ""
    return get("name"), get("description")


def inspect(path: Path):
    try:
        z = zipfile.ZipFile(path)
    except zipfile.BadZipFile:
        return {"file": str(path), "error": "스킬 파일(zip)이 아니에요"}
    names = [n for n in z.namelist() if not n.endswith("/")]
    tops = {n.split("/")[0] for n in z.namelist() if "/" in n}
    bad = [n for n in z.namelist() if n.startswith(("/", "\\")) or ".." in Path(n).parts or re.match(r"^[A-Za-z]:", n)]
    sk = [n for n in names if n.count("/") == 1 and n.endswith("/SKILL.md")]
    name, desc = front(z.read(sk[0]).decode("utf-8", "ignore")) if sk else ("", "")
    folder = sk[0].split("/")[0] if sk else (next(iter(tops)) if len(tops) == 1 else "")
    scripts = [n for n in names if re.search(r"\.(py|js|mjs|sh|ps1|bat|cmd|exe)$", n, re.I)]
    return {
        "file": str(path), "fileName": path.name, "size": path.stat().st_size,
        "name": name or folder, "folder": folder, "description": desc,
        "count": len(names), "files": names[:60], "scripts": scripts[:40], "scriptCount": len(scripts),
        "ok": bool(sk) and len(tops) == 1 and not bad,
        "problem": None if sk and len(tops) == 1 and not bad else ("SKILL.md 가 없어요" if not sk else "압축 안 폴더가 여러 개예요" if len(tops) != 1 else "위험한 경로가 들어 있어요"),
        "installed": bool(folder) and (SKILLS / folder).exists(),
    }


def installed():
    out = []
    if SKILLS.exists():
        for d in sorted(SKILLS.iterdir()):
            md = d / "SKILL.md"
            name, desc = front(md.read_text(encoding="utf-8", errors="ignore")) if md.exists() else (d.name, "")
            out.append({"folder": d.name, "name": name or d.name, "description": desc, "protected": d.name in PROTECTED, "link": d.is_symlink()})
    return out


def main():
    cmd = sys.argv[1]
    if cmd == "list":
        files = []
        for folder in sys.argv[2:]:
            p = Path(folder)
            if p.exists():
                files += [inspect(f) for f in sorted(p.glob("*.skill"))]
        print(json.dumps({"files": files, "installed": installed()}, ensure_ascii=False))
    elif cmd == "install":
        path = Path(sys.argv[2]); overwrite = "--overwrite" in sys.argv
        info = inspect(path)
        if not info.get("ok"):
            sys.exit("설치 못 해요: " + (info.get("problem") or info.get("error") or "알 수 없음"))
        dest = SKILLS / info["folder"]
        if info["folder"] in PROTECTED:
            sys.exit("앱이 쓰는 스킬 이름이라 덮어쓸 수 없어요")
        if dest.exists():
            if not overwrite:
                sys.exit("이미 설치돼 있어요 (다시 설치하려면 덮어쓰기)")
            shutil.rmtree(dest)
        SKILLS.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(path) as z:
            for m in z.infolist():
                target = (SKILLS / m.filename).resolve()
                if not str(target).startswith(str(dest.resolve())):
                    continue
                if m.is_dir():
                    target.mkdir(parents=True, exist_ok=True)
                else:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(z.read(m))
        print(json.dumps({"ok": True, "folder": info["folder"], "path": str(dest)}, ensure_ascii=False))
    else:
        sys.exit("알 수 없는 명령")


if __name__ == "__main__":
    main()
