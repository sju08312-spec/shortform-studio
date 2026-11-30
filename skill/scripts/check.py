"""5단계 '확인' — 렌더 전에 컷 이미지/클립을 한 장에 모아 보기 (out/컷확인.jpg)
사용: python check.py <프로젝트>
컷 번호·길이·모션·자막이 같이 적혀 있어요. 이 사진을 보고 마음에 안 드는 컷만 다시 만들어요.
"""
import argparse, subprocess, tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from common import project_dir, load

FONT = r"C:\Windows\Fonts\malgun.ttf"


def thumb(path: Path, trim=0.0):
    if path.suffix.lower() in (".mp4", ".mov", ".webm", ".m4v"):
        f = Path(tempfile.mkdtemp()) / "t.jpg"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{trim+0.3:.2f}", "-i", str(path), "-frames:v", "1", str(f)], check=True)
        path = f
    im = Image.open(path).convert("RGB")
    W, H = 270, 480
    s = max(W / im.width, H / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)))
    l, t = (im.width - W) // 2, (im.height - H) // 2
    return im.crop((l, t, l + W, t + H))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    a = ap.parse_args()
    d = project_dir(a.project)
    edit = load(d / "edit.json")
    cuts = edit["cuts"]
    cols = min(5, len(cuts)); rows = (len(cuts) + cols - 1) // cols
    W, H, T = 270, 480, 64
    canvas = Image.new("RGB", (cols * W, rows * (H + T)), "white")
    dr = ImageDraw.Draw(canvas)
    try:
        fb, fs = ImageFont.truetype(FONT, 18), ImageFont.truetype(FONT, 14)
    except OSError:
        fb = fs = ImageFont.load_default()
    for i, c in enumerate(cuts):
        x, y = (i % cols) * W, (i // cols) * (H + T)
        p = d / c["src"]
        if p.exists():
            canvas.paste(thumb(p, c.get("trimStart", 0)), (x, y + T))
        else:
            dr.rectangle((x + 4, y + T, x + W - 4, y + T + H), outline="red", width=3)
            dr.text((x + 20, y + T + 220), "이미지 없음", fill="red", font=fb)
        dr.text((x + 6, y + 4), f"{c['id']} · {c['dur']}초 · {c.get('motion','-')}", fill="black", font=fb)
        dr.text((x + 6, y + 30), (c.get("subtitle") or "")[:18], fill="#555", font=fs)
    out = d / "out" / "컷확인.jpg"
    out.parent.mkdir(exist_ok=True)
    canvas.save(out, quality=88)
    print(out)


if __name__ == "__main__":
    main()
