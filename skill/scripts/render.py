"""edit.json → 최종 mp4 렌더 (Remotion 'studio' 컴포지션)
사용:
  python render.py <프로젝트>            # out/<제목>_v1.mp4, v2 ... 자동 번호
  python render.py <프로젝트> --draft    # 절반 크기 빠른 미리보기 out/draft.mp4
  python render.py <프로젝트> --sheet    # 렌더 후 컷마다 한 장씩 뽑은 확인용 out/sheet.jpg 도 만듦
  python render.py <프로젝트> --check    # 렌더 없이 파일 빠진 것만 검사
"""
import argparse, shutil, subprocess, sys, tempfile
from pathlib import Path
from common import project_dir, load, save, probe_dur, ENGINE, SP


def prepare(d: Path):
    edit = load(d / "edit.json")
    problems = []
    for c in edit["cuts"]:
        f = d / c["src"]
        if not f.exists():
            problems.append(f"컷 {c['id']}: 파일 없음 {c['src']}")
        elif f.suffix.lower() in (".mp4", ".mov", ".webm", ".m4v"):
            L = probe_dur(f) - c.get("trimStart", 0)
            if L and c["dur"] > L + 0.05:
                problems.append(f"컷 {c['id']}: 클립 길이 {L:.2f}초 < 설정 {c['dur']}초 (끝이 멈춰 보여요)")
    au = edit.get("audio") or {}
    for n in au.get("narration") or []:
        if not (d / n["src"]).exists():
            problems.append(f"나레이션 없음 {n['src']}")
        else:
            n["dur"] = probe_dur(d / n["src"])
    for n in au.get("sfx") or []:
        if not (d / n["src"]).exists():
            problems.append(f"효과음 없음 {n['src']}")
    if au.get("bgm") and not (d / au["bgm"]["src"]).exists():
        problems.append(f"BGM 없음 {au['bgm']['src']}")
    if not au.get("bgm"):
        au.pop("bgm", None)
    edit["audio"] = au
    total = sum(c["dur"] for c in edit["cuts"])
    for s in edit.get("subtitles") or []:
        if s["from"] >= total:
            problems.append(f"자막 '{s['text']}' 이 영상 끝({total:.1f}초) 뒤에 있어요")
    return edit, problems, total


def sheet(video: Path, edit, out: Path):
    from PIL import Image, ImageDraw
    tmp = Path(tempfile.mkdtemp())
    t, thumbs = 0.0, []
    for c in edit["cuts"]:
        mid = t + c["dur"] * 0.6
        f = tmp / f"{c['id']}.jpg"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{mid:.2f}", "-i", str(video), "-frames:v", "1", "-vf", "scale=270:-1", str(f)], check=True)
        thumbs.append((c["id"], f"{t:.1f}s", f))
        t += c["dur"]
    cols = min(5, len(thumbs)); rows = (len(thumbs) + cols - 1) // cols
    W, H = 270, 480
    canvas = Image.new("RGB", (cols * W, rows * (H + 30)), "white")
    dr = ImageDraw.Draw(canvas)
    for i, (cid, ts, f) in enumerate(thumbs):
        x, y = (i % cols) * W, (i // cols) * (H + 30)
        canvas.paste(Image.open(f).resize((W, H)), (x, y + 30))
        dr.text((x + 8, y + 8), f"{cid}  {ts}", fill="black")
    canvas.save(out, quality=88)
    shutil.rmtree(tmp, ignore_errors=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("--draft", action="store_true")
    ap.add_argument("--sheet", action="store_true")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--out")
    a = ap.parse_args()

    d = project_dir(a.project)
    edit, problems, total = prepare(d)
    print(f"컷 {len(edit['cuts'])}개 · {total:.1f}초 · 자막 {len(edit.get('subtitles') or [])}줄")
    for p in problems:
        print("⚠", p)
    if a.check:
        return
    if any("없음" in p for p in problems):
        sys.exit("빠진 파일이 있어서 렌더를 멈췄어요.")

    (d / "out").mkdir(exist_ok=True)
    props = d / "out" / "_props.json"
    save(props, edit)
    if a.out:
        out = Path(a.out)
    elif a.draft:
        out = d / "out" / "draft.mp4"
    else:
        base = edit.get("title") or d.name
        n = 1
        while (d / "out" / f"{base}_v{n}.mp4").exists():
            n += 1
        out = d / "out" / f"{base}_v{n}.mp4"

    cmd = [shutil.which("npx") or "npx", "remotion", "render", "src/index.ts", "studio", str(out),
           f"--props={props}", f"--public-dir={d}", *SP.chrome_args(),
           "--gl=swiftshader", "--timeout=120000", "--crf=18", "--log=warn"]
    if a.draft:
        cmd.append("--scale=0.5")
    print("렌더 중… (컷 수에 따라 1~5분)")
    # 진행 로그는 25% 단위로만 보여 줌
    proc = subprocess.Popen(cmd, cwd=ENGINE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="ignore")
    shown = -1
    for line in proc.stdout:
        line = line.rstrip()
        m = __import__("re").match(r"Rendered (\d+)/(\d+)", line)
        if m:
            pct = int(m[1]) * 100 // max(1, int(m[2])) // 25 * 25
            if pct > shown:
                shown = pct; print(f"  {pct}%")
            continue
        if line.startswith(("Bundling", "Copying public", "Encoded", "npm notice", "Getting composition")) or not line:
            continue
        print(" ", line)
    r = proc.wait()
    if r != 0:
        sys.exit("렌더 실패 — 위 오류를 확인하세요. 'Timed out' 이면 한 번 더 실행해 보세요.")
    print("완성:", out)
    if a.sheet:
        sheet(out, edit, d / "out" / "sheet.jpg")
        print("확인용:", d / "out" / "sheet.jpg")


if __name__ == "__main__":
    main()
