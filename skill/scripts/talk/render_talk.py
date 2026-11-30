"""talk.json → mp4 (Remotion 'talk' 컴포지션)
사용: python render_talk.py <프로젝트폴더> [--draft] [--frames 0-90] [--still 3.5 ...]
  --draft : 절반 크기 빠른 확인용 → out/draft.mp4
  --still : 지정 초의 한 장면만 png 로 (여러 개 가능) → out/still_<초>.png
"""
import argparse, json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

import sys as _s; from pathlib import Path as _P; _s.path.insert(0, str(_P(__file__).resolve().parent.parent))
import studio_paths as SP   # PC마다 다른 경로 (~/.shortform-studio.json)
ENGINE = SP.ENGINE
COMMON = [*SP.chrome_args(), "--gl=swiftshader", "--timeout=180000", "--log=warn"]


def run(cmd):
    p = subprocess.Popen(cmd, cwd=ENGINE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="ignore")
    shown = -1
    for line in p.stdout:
        line = line.rstrip()
        m = re.match(r"Rendered (\d+)/(\d+)", line)
        if m:
            pct = int(m[1]) * 100 // max(1, int(m[2])) // 20 * 20
            if pct > shown:
                shown = pct; print(f"  {pct}%", flush=True)
            continue
        if line and not line.startswith(("Bundling", "Copying public", "Encoded", "Getting composition")):
            print(" ", line, flush=True)
    return p.wait()


def lean_public(d: Path, talk: dict) -> Path:
    """렌더에 필요한 파일만 모은 폴더 (하드링크 = 디스크 자리 안 차지). Remotion 이 public 폴더를 통째로 임시 폴더에 복사하므로,
    프로젝트 전체(예전 완성본 mp4·편집기 영상 등)를 넘기면 렌더마다 수백 MB씩 쌓여 디스크가 찬다."""
    pub = d / ".render_public"
    if pub.exists():
        shutil.rmtree(pub, ignore_errors=True)
    au = talk.get("audio") or {}
    files = {talk["src"], *[x["src"] for x in au.get("sfx", [])], *([au["bgm"]["src"]] if au.get("bgm") else []),
             *([au["voice"]] if isinstance(au.get("voice"), str) else [])}   # 에코 정리한 음성 트랙
    files |= {s[k] for s in talk.get("segs", []) for k in ("file", "video") if isinstance(s.get(k), str)}
    files |= {b["file"] for b in talk.get("beats", []) if b.get("file")}
    files |= {p.relative_to(d).as_posix() for p in (d / "fonts").glob("*")} if (d / "fonts").exists() else set()
    for f in files:
        src, dst = d / f, pub / f
        if not src.exists():
            continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        try:
            os.link(src, dst)
        except OSError:
            shutil.copy2(src, dst)
    return pub


def temp_bundles():
    t = Path(tempfile.gettempdir())
    return {p for p in t.glob("remotion-*") if p.is_dir()}


def clean_bundles(before):
    """이번 렌더가 만든 Remotion 임시 폴더만 지움 (다른 렌더가 쓰는 건 그대로)."""
    for p in temp_bundles() - before:
        shutil.rmtree(p, ignore_errors=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("--draft", action="store_true")
    ap.add_argument("--frames")
    ap.add_argument("--still", nargs="*", type=float)
    ap.add_argument("--out")
    a = ap.parse_args()
    d = Path(a.project).resolve()
    talk = json.loads((d / "talk.json").read_text(encoding="utf-8"))
    # 렌더 전 검사: 빠진 파일이 있으면 몇 분 렌더하다 실패하므로 먼저 멈춘다
    au = talk.get("audio") or {}
    need = [talk["src"]] + [x["src"] for x in au.get("sfx", [])] + ([au["bgm"]["src"]] if au.get("bgm") else [])
    missing = sorted({f for f in need if not (d / f).exists()})
    if missing:
        sys.exit("빠진 파일이 있어요: " + ", ".join(missing))
    (d / "out").mkdir(exist_ok=True)
    props = d / "out" / "_talk_props.json"
    props.write_text(json.dumps(talk, ensure_ascii=False), encoding="utf-8")
    npx = shutil.which("npx") or "npx"
    pub = lean_public(d, talk)
    base = [f"--props={props}", f"--public-dir={pub}"] + COMMON
    before = temp_bundles()

    if a.still:
        for t in a.still:
            out = d / "out" / f"still_{t:05.1f}.png"
            r = run([npx, "remotion", "still", "src/index.ts", "talk", str(out), f"--frame={int(t * 30)}", "--scale=0.5"] + base)
            print("still:", out if r == 0 else "실패")
            clean_bundles(before)
        return

    if a.out:
        out = Path(a.out)
    elif a.draft:
        out = d / "out" / "draft.mp4"
    else:
        n = 1
        while (d / "out" / f"{talk.get('title', d.name)}_v{n}.mp4").exists():
            n += 1
        out = d / "out" / f"{talk.get('title', d.name)}_v{n}.mp4"
    cmd = [npx, "remotion", "render", "src/index.ts", "talk", str(out), "--crf=19", "--concurrency=4"] + base
    if a.draft:
        cmd.append("--scale=0.5")
    if a.frames:
        cmd.append(f"--frames={a.frames}")
    print(f"렌더 중… {talk['total']:.0f}초 영상")
    ok = run(cmd) == 0
    clean_bundles(before)
    if not ok:   # 'Timed out' 은 대부분 한 번 더 돌리면 됨 (이 PC는 소프트웨어 렌더링이라 가끔 느려짐)
        print("한 번 더 시도해요…", flush=True)
        ok = run(cmd) == 0
        clean_bundles(before)
        if not ok:
            sys.exit("렌더 실패 — 위 오류를 확인하세요")
    if not a.draft:   # 릴스·쇼츠 기준 음량(-14 LUFS)으로 맞춤 (화면은 그대로 복사)
        tmp = out.with_suffix(".norm.mp4")
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(out), "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(tmp)])
        if r.returncode == 0:
            tmp.replace(out)
    print("완성:", out)


if __name__ == "__main__":
    main()
