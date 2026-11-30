"""이미지를 1080x1920(9:16)으로 맞추기 — 가운데 기준으로 잘라서 채움
사용: python fit.py <이미지...>   (제자리에서 덮어씀)
      python fit.py img/c01.png --focus 0.35   # 위아래를 자를 때 기준 높이(0=위, 1=아래), 얼굴이 위쪽이면 0.3~0.4
"""
import argparse, sys
from PIL import Image

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass


def fit_916(path, w=1080, h=1920, focus=0.5):
    im = Image.open(path).convert("RGB")
    sw, sh = im.size
    scale = max(w / sw, h / sh)
    nw, nh = round(sw * scale), round(sh * scale)
    im = im.resize((nw, nh), Image.LANCZOS)
    left = (nw - w) // 2
    top = int((nh - h) * focus)
    im.crop((left, top, left + w, top + h)).save(path)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+")
    ap.add_argument("--focus", type=float, default=0.5)
    a = ap.parse_args()
    for f in a.files:
        fit_916(f, focus=a.focus)
        print("맞춤:", f)
