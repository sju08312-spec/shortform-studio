"""보관함 예시 영상 만들기 — 모션 부품·전환·스타일 레시피를 짧은 미리보기 mp4 로
결과: 숏폼스튜디오/보관함/모션/<키>.mp4 , 보관함/스타일/<레시피>.mp4
사용: python make_library.py [--base <talk 프로젝트 폴더>] [--only card,list]
"""
import argparse, json, os, shutil, subprocess, sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

HERE = Path(__file__).parent
import sys as _s; from pathlib import Path as _P; _s.path.insert(0, str(_P(__file__).resolve().parent.parent))
import studio_paths as SP   # PC마다 다른 경로 (~/.shortform-studio.json)
STUDIO = SP.STUDIO
LIB = STUDIO / "보관함"
BASE = STUDIO / "프로젝트" / "2026-11-27_촬영본1_스토리텔링OS"
SEG = (64.38, 68.84)   # 예시 배경으로 쓸 원본 구간 (말하는 장면)


def demo_talk(theme_key, beats, trans="cut", recipe=None):
    sys.path.insert(0, str(HERE))
    import build_talk as B
    th = dict(B.THEMES[theme_key]); th["gfxY"] = 0.47
    a, b = SEG
    mid = (a + b) / 2
    segs = [{"from": a, "to": mid, "at": 0, "zoom": 1.0, "ox": 0.5, "oy": 0.27, "trans": "cut"},
            {"from": mid, "to": b, "at": mid - a, "zoom": 1.16, "ox": 0.5, "oy": 0.27, "trans": trans}]
    words = ["일을", "하는", "데", "있어서", "선택권이", "나에게", "있는", "것이", "저한테", "굉장히", "중요했고요"]
    L = b - a; step = L / len(words)
    pages, cur = [], []
    for i, w in enumerate(words):
        cur.append({"t": w, "s": round(i * step, 3), "e": round((i + 1) * step, 3), "em": w == "선택권이"})
        if len(cur) == 3 or i == len(words) - 1:
            pages.append({"s": cur[0]["s"], "e": cur[-1]["e"], "words": cur}); cur = []
    sfx = []
    for bt in beats:
        for (n, off, v) in B.SFX_RULES.get(bt["type"], []):
            sfx.append({"src": f"audio/sfx/{n}.wav", "at": round(bt["s"] + off, 3), "vol": v})
        for it in bt.get("items", []):
            sfx.append({"src": "audio/sfx/click.wav", "at": it["at"], "vol": 0.5})
    if trans != "cut":
        sfx.append({"src": "audio/sfx/whoosh.wav", "at": round(mid - a - 0.05, 3), "vol": 0.4})
    if recipe and recipe.get("sfx") == "off":
        sfx = []
    return {"title": "demo", "fps": 30, "src": "src.mp4", "total": round(L, 3), "segs": segs, "pages": pages, "beats": beats,
            "theme": th, "progress": True, "grade": "contrast(1.05) saturate(1.08)",
            "topTitle": {"text": "모션 *보관함* 예시", "from": 0}, "audio": {"sfx": sfx, "voiceVol": 1.0}}


def render(talk, out):
    tmp = LIB / "_demo"
    (tmp / "audio" / "sfx").mkdir(parents=True, exist_ok=True)
    if not (tmp / "src.mp4").exists():
        try:
            os.link(BASE / "src.mp4", tmp / "src.mp4")
        except Exception:
            shutil.copy(BASE / "src.mp4", tmp / "src.mp4")
    for f in (STUDIO / "소리" / "synth").glob("*.wav"):
        if not (tmp / "audio" / "sfx" / f.name).exists():
            shutil.copy(f, tmp / "audio" / "sfx" / f.name)
    (tmp / "talk.json").write_text(json.dumps(talk, ensure_ascii=False), encoding="utf-8")
    out.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run([sys.executable, "-X", "utf8", str(HERE / "render_talk.py"), str(tmp), "--draft", "--out", str(out)], capture_output=True, text=True, encoding="utf-8", errors="ignore")
    print(("✓ " if r.returncode == 0 else "✗ ") + out.name, "" if r.returncode == 0 else r.stdout[-400:])


def still(talk, out, t=1.6):
    tmp = LIB / "_demo"
    (tmp / "talk.json").write_text(json.dumps(talk, ensure_ascii=False), encoding="utf-8")
    r = subprocess.run([sys.executable, "-X", "utf8", str(HERE / "render_talk.py"), str(tmp), "--still", str(t)], capture_output=True, text=True, encoding="utf-8", errors="ignore")
    src = tmp / "out" / f"still_{t:05.1f}.png"
    if src.exists():
        out.parent.mkdir(parents=True, exist_ok=True); shutil.move(str(src), out); print("✓", out.name)
    else:
        print("✗", out.name, r.stdout[-300:])


def sfx_demo():
    """효과음 세기 미리듣기: whoosh → pop → click → ding 을 차례로"""
    import wave, numpy as np
    syn = STUDIO / "소리" / "synth"
    (LIB / "소리미리듣기").mkdir(parents=True, exist_ok=True)
    for name, k in (("strong", 1.0), ("soft", 0.5)):
        mix = np.zeros((48000 * 4, 2))
        for i, (f, v) in enumerate((("whoosh", .45), ("pop", .5), ("click", .5), ("tick", .35), ("ding", .4))):
            with wave.open(str(syn / f"{f}.wav")) as w:
                x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, 2) / 32767
            at = int(48000 * (0.2 + i * 0.7)); mix[at:at + len(x)] += x[: len(mix) - at] * v * k
        with wave.open(str(LIB / "소리미리듣기" / f"{name}.wav"), "wb") as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(48000); w.writeframes((np.clip(mix, -1, 1) * 32767).astype(np.int16).tobytes())
    print("✓ 효과음 미리듣기")


def axes_previews(only=None):
    sfx_demo()
    ax = json.loads((HERE / "library" / "axes.json").read_text(encoding="utf-8"))
    beats = [{"type": "keyword", "s": 0.3, "e": 2.2, "text": "선택권"}]
    for k, o in ax["자막"]["options"].items():
        if only and f"자막_{k}" not in only: continue
        t = demo_talk("info-yellow", beats, "cut"); t["theme"]["capStyle"] = o["patch"]["themeOverride"]["capStyle"]
        render(t, LIB / "축" / f"자막_{k}.mp4")
    lst = [{"type": "list", "s": 0.2, "e": 4.0, "title": "나의 코어 3", "items": [{"text": "주체성", "at": 0.4}, {"text": "실무 AX 교육", "at": 0.8}, {"text": "이기적 공유", "at": 9}]}]
    for k, o in ax["디자인"]["options"].items():
        if only and f"디자인_{k}" not in only: continue
        still(demo_talk(o["patch"]["theme"], lst, "cut"), LIB / "축" / f"디자인_{k}.png")
    # 컷 미리보기는 비슷한 레시피 영상을 그대로 씀
    for k, src in (("fast", "스타일/hormozi.mp4"), ("calm", "스타일/calm.mp4"), ("normal", "모션/t_zoom.mp4")):
        if (LIB / src).exists():
            shutil.copy(LIB / src, LIB / "축" / f"컷_{k}.mp4")


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--only"); ap.add_argument("--axes", action="store_true"); a = ap.parse_args()
    if a.axes:
        return axes_previews(set(a.only.split(",")) if a.only else None)
    only = set(a.only.split(",")) if a.only else None
    motions = json.loads((HERE / "library" / "motions.json").read_text(encoding="utf-8"))
    recipes = json.loads((HERE / "library" / "recipes.json").read_text(encoding="utf-8"))
    for k, m in motions.items():
        if only and k not in only:
            continue
        beats = []
        if "beat" in m:
            bt = json.loads(json.dumps(m["beat"])); bt["s"] = 0.3; bt["e"] = round(0.3 + min(bt.pop("dur"), 4.0), 2)
            if bt["type"] == "list":
                bt["items"] = [{"text": it["text"], "at": round(0.8 + i * 0.9, 2)} for i, it in enumerate(bt["items"])]
            beats.append(bt)
        render(demo_talk("info-yellow", beats, m.get("trans", "cut")), LIB / "모션" / f"{k}.mp4")
    for k, r in recipes.items():
        if only and k not in only:
            continue
        st = r["settings"]
        bt = {"type": "keyword", "s": 0.4, "e": 2.0, "text": "선택권"}
        render(demo_talk(st.get("theme", "info-yellow"), [bt], "zoom", st), LIB / "스타일" / f"{k}.mp4")


if __name__ == "__main__":
    main()
