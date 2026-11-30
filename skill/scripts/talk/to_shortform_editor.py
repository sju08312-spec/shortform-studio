"""숏폼 스튜디오 편집안(talk.json) → selfish-shortform-edit 의 「나만의 숏폼 편집기」(검은 화면) 프로젝트로 보내기.

    python talk/to_shortform_editor.py <프로젝트폴더> [--refresh]

만드는 것: <프로젝트>/편집기/video/main/
  media/cut.mp4   점프컷만 이어 붙인 영상 (src.mp4 에서 talk.json 의 segs 대로)
  edit.json       자막(captions) · 위 글자(overlays: 훅·키워드·챕터·숫자·VS·CTA·이모지·자료) · 카메라 줌 · 효과음
  fonts/ sfx/ hyperframes.json package.json index.html(build.ts)
edit.json 이 이미 있으면 덮어쓰지 않는다 (편집기에서 고친 것 보호). --refresh 면 edit.json.bak 으로 백업하고 새로 만든다.
"""
import argparse, json, re, shutil, subprocess, sys, time
from pathlib import Path

SKILL = Path.home() / ".claude" / "skills" / "selfish-shortform-edit" / "tools" / "shortform-editor"
FONT = Path.home() / ".claude" / "skills" / "selfish-motion-shortform" / "library" / "code-effects" / "_lib" / "fonts" / "PretendardVariable.ttf"


def captions(talk, th):
    out = []
    y = round((th.get("capY") or 0.74) * 1920)
    size = round((th.get("capSize") or 68) * 0.85)
    for i, pg in enumerate(talk.get("pages", [])):
        text = " ".join(f"**{w['t']}**" if w.get("em") else w["t"] for w in pg["words"])
        out.append({"id": f"cap{i + 1}", "start": round(pg["s"], 2), "end": round(pg["e"], 2), "text": text, "x": 540, "y": y, "size": size, "enter": "pop"})
    return out


def overlays(talk, th, comp: Path, proj: Path):
    out, gy = [], round((th.get("gfxY") or 0.45) * 1920)
    for i, b in enumerate(talk.get("beats", [])):
        t, s, e = b.get("type"), round(b["s"], 2), round(b["e"], 2)
        base = {"id": f"ov{i + 1}", "start": s, "end": e, "x": 540, "y": gy}
        if t in ("hook", "title"):
            raw = b.get("text", "")
            lines = raw.split("\n")
            if "*" in raw:   # 스튜디오의 *강조* → 편집기의 **강조**
                txt = re.sub(r"\*+([^*]+)\*+", r"**\1**", raw)
            else:            # 강조 표시가 없으면 마지막 줄을 강조 (스튜디오 훅과 같은 규칙)
                txt = "\n".join(f"**{l}**" if j == len(lines) - 1 and len(lines) > 1 else l for j, l in enumerate(lines))
            out.append({**base, "kind": "headline", "text": txt, "fontSize": 110, "enter": "slam", "exit": "none"})
            if b.get("sub"):
                out.append({**base, "id": base["id"] + "s", "kind": "chapter", "text": b["sub"], "y": gy - 170, "fontSize": 44})
        elif t == "keyword":
            out.append({**base, "kind": "headline", "text": f"**{b.get('text', '')}**", "fontSize": 120, "enter": "slam", "exit": "none"})
        elif t == "chapter":
            out.append({**base, "kind": "chapter", "text": b.get("text", ""), "x": 300, "y": 230})
        elif t == "number":
            out.append({**base, "kind": "headline", "text": f"**{b.get('prefix', '')}{b.get('value', '')}{b.get('suffix', '')}**\n{b.get('label', '')}".strip(), "fontSize": 120, "enter": "rise"})
        elif t == "versus":
            out.append({**base, "kind": "title", "text": f"{b.get('left', '')}  VS  {b.get('right', '')}", "fontSize": 64, "bg": "#111", "color": "#fff"})
        elif t in ("cta", "card"):
            out.append({**base, "kind": "headline", "text": b.get("text", "") + (f"\n{b['sub']}" if b.get("sub") else ""), "fontSize": 96, "enter": "rise"})
        elif t == "list":
            out.append({**base, "kind": "headline", "text": "**" + b.get("title", "") + "**\n" + "\n".join("✓ " + it["text"] for it in b.get("items", [])), "fontSize": 70, "enter": "rise"})
        elif t == "split":
            out.append({**base, "kind": "title", "text": b.get("title", "").replace("*", ""), "y": 300, "fontSize": 60})
        elif t == "emoji":
            out.append({**base, "kind": "emoji", "emoji": b.get("text", "✨"), "size": b.get("size", 200), "x": round((b.get("x") or 0.75) * 1080), "y": round((b.get("y") or 0.3) * 1920)})
        elif t == "media" and b.get("file"):
            src = proj / b["file"]
            if src.exists():
                (comp / "media").mkdir(exist_ok=True)
                shutil.copy(src, comp / "media" / src.name)
                out.append({**base, "kind": "screen", "src": f"media/{src.name}"})
    return out


def camera(talk):
    kfs, segs = [], talk.get("segs", [])
    for i, sg in enumerate(segs):
        z, ax, ay = sg.get("zoom") or 1, round((sg.get("ox") or 0.5) * 1080), round((sg.get("oy") or 0.32) * 1920)
        kfs.append({"t": round(sg["at"], 3), "scale": round(z, 3), "ax": ax, "ay": ay, "ease": "none"})
        nxt = segs[i + 1]["at"] if i + 1 < len(segs) else None
        if nxt:
            kfs.append({"t": round(nxt - 0.01, 3), "scale": round(z, 3), "ax": ax, "ay": ay, "ease": "none"})
    return kfs


def cut_video(talk, proj: Path, out: Path):
    segs = talk.get("segs", [])
    src = proj / talk["src"]
    parts, n = [], len(segs)
    for i, sg in enumerate(segs):
        parts.append(f"[0:v]trim={sg['from']}:{sg['to']},setpts=PTS-STARTPTS[v{i}];[0:a]atrim={sg['from']}:{sg['to']},asetpts=PTS-STARTPTS[a{i}]")
    fc = ";".join(parts) + ";" + "".join(f"[v{i}][a{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=1[v][a]"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-filter_complex", fc, "-map", "[v]", "-map", "[a]",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", str(out)], check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("proj")
    ap.add_argument("--refresh", action="store_true")
    a = ap.parse_args()
    proj = Path(a.proj).resolve()
    talk = json.loads((proj / "talk.json").read_text(encoding="utf-8"))
    th = talk.get("theme") or {}
    comp = proj / "편집기" / "video" / "main"
    for d in ("media", "fonts", "sfx"):
        (comp / d).mkdir(parents=True, exist_ok=True)
    ep = comp / "edit.json"
    if ep.exists() and not a.refresh:
        print("편집기 프로젝트가 이미 있어요 (고친 내용 그대로). 새로 가져오려면 --refresh")
    else:
        if ep.exists():
            shutil.copy(ep, comp / f"edit.{time.strftime('%Y%m%d-%H%M%S')}.bak.json")
        print("점프컷 영상 만드는 중…")
        cut_video(talk, proj, comp / "media" / "cut.mp4")
        sfx = []
        for i, x in enumerate((talk.get("audio") or {}).get("sfx", [])):
            f = proj / x["src"]
            if f.exists():
                shutil.copy(f, comp / "sfx" / f.name)
                sfx.append({"id": f"s{i + 1}", "name": f.stem, "file": f"sfx/{f.name}", "start": round(x["at"], 2), "end": round(x["at"] + 1.0, 2), "volume": round(x.get("vol", 0.4), 2)})
        edit = {"width": 1080, "height": 1920, "duration": round(talk["total"], 2), "source": "media/cut.mp4",
                "captions": captions(talk, th), "overlays": overlays(talk, th, comp, proj), "camera": camera(talk), "effects": [],
                "feedback": [], "style": {"preset": "clean" if th.get("capLook") == "clean" else "basic"}, "sfx": sfx,
                "_from": "숏폼 스튜디오 talk.json 에서 가져옴 " + time.strftime("%Y-%m-%d %H:%M")}
        ep.write_text(json.dumps(edit, ensure_ascii=False, indent=1), encoding="utf-8")
        # 되돌려 가져올 때 "무엇을 고쳤는지" 비교하려고, 보낼 때의 모습과 원래 비트를 따로 저장
        (proj / "편집기" / "보낸편집안.json").write_text(json.dumps({"edit": edit, "beats": talk.get("beats", []), "total": talk.get("total")}, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"edit.json: 자막 {len(edit['captions'])} · 위 글자 {len(edit['overlays'])} · 카메라 {len(edit['camera'])} · 효과음 {len(sfx)}")
    if FONT.exists() and not (comp / "fonts" / FONT.name).exists():
        shutil.copy(FONT, comp / "fonts" / FONT.name)
    (comp / "hyperframes.json").exists() or (comp / "hyperframes.json").write_text(json.dumps({
        "$schema": "https://hyperframes.heygen.com/schema/hyperframes.json",
        "registry": "https://raw.githubusercontent.com/heygen-com/hyperframes/main/registry",
        "paths": {"blocks": "compositions", "components": "compositions/components", "assets": "assets"},
        "media": {"autoProxy": True}, "authoringSkill": "selfish-shortform-edit"}, indent=2), encoding="utf-8")
    (comp / "package.json").exists() or (comp / "package.json").write_text(json.dumps({
        "name": "main", "private": True, "type": "module",
        "scripts": {"check": "npx --yes hyperframes@0.9.40 check", "render": "npx --yes hyperframes@0.9.40 render"}}, indent=2), encoding="utf-8")
    r = subprocess.run(["node", str(SKILL / "build.ts"), str(comp)], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        print("⚠ index.html 만들기 실패:", (r.stderr or "")[-300:])
    print("준비 끝:", comp)


if __name__ == "__main__":
    main()
