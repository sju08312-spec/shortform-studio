"""촬영본 하나 → 토킹헤드 편집 프로젝트 준비 (1단계 자동)
  1. 프로젝트 폴더 만들기: 숏폼스튜디오/프로젝트/<날짜>_<이름>/
  2. 편집용 영상: 세로 1080x1920 · 30fps · 키프레임 촘촘(탐색 빠름) · 목소리 정리(저음컷·잡음·음량 -14 LUFS)
  3. whisper 받아쓰기 (단어 단위 시각) → whisper.json, 받아쓰기.txt
  4. plan.json 뼈대 (모든 문장이 컷으로 들어간 상태 — 여기서 Claude/편집기로 고름)
  5. 화면 모아보기(contact.jpg) — 얼굴 위치 확인용

사용: python prep_talk.py <영상파일> <이름> [--model small] [--proxy 이미만든.mp4] [--whisper 이미만든.json]
"""
import argparse, datetime, json, shutil, subprocess, sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

import sys as _s; from pathlib import Path as _P; _s.path.insert(0, str(_P(__file__).resolve().parent.parent))
import studio_paths as SP   # PC마다 다른 경로 (~/.shortform-studio.json)
PROJECTS = SP.PROJECTS


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video"); ap.add_argument("name")
    ap.add_argument("--model", default="small")
    ap.add_argument("--proxy"); ap.add_argument("--whisper"); ap.add_argument("--dir", help="이미 있는 프로젝트 폴더에 준비")
    a = ap.parse_args()
    d = Path(a.dir) if a.dir else PROJECTS / f"{datetime.date.today():%Y-%m-%d}_{a.name}"
    d.mkdir(parents=True, exist_ok=True)
    src = d / "src.mp4"
    if not src.exists():
        if a.proxy:
            try:
                src.hardlink_to(Path(a.proxy))
            except Exception:
                shutil.copy(a.proxy, src)
        else:
            print("편집용 영상 만드는 중…")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.video,
                            "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p",
                            "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-g", "15",
                            "-af", "highpass=f=80,afftdn=nf=-25,loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000",
                            "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(src)], check=True)
    wj = d / "whisper.json"
    if not wj.exists():
        if a.whisper:
            shutil.copy(a.whisper, wj)
        else:
            print("받아쓰기 중… (CPU면 영상 길이의 1~3배 시간)")
            wav = d / "_voice.wav"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vn", "-ac", "1", "-ar", "16000", str(wav)], check=True)
            import whisper
            r = whisper.load_model(a.model).transcribe(str(wav), language="ko", word_timestamps=True)
            wj.write_text(json.dumps(r, ensure_ascii=False), encoding="utf-8")
            wav.unlink(missing_ok=True)
    r = json.loads(wj.read_text(encoding="utf-8"))
    lines = [f"{s['start']:7.2f} ~ {s['end']:7.2f} | {s['text'].strip()}" for s in r["segments"]]
    (d / "받아쓰기.txt").write_text("\n".join(lines), encoding="utf-8")
    # 화면 모아보기: 길이와 상관없이 24장(8x3)이 고르게 차도록 간격을 맞춤 (짧은 영상이면 검은 칸이 생기던 문제)
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(src)], capture_output=True, text=True).stdout.strip() or 120)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vf", f"fps={24 / max(dur, 1):.4f},scale=180:-1,tile=8x3", "-frames:v", "1", str(d / "contact.jpg")])
    if not (d / "plan.json").exists():
        plan = {"title": a.name, "source": "src.mp4", "whisper": "whisper.json", "theme": "info-yellow",
                "face": {"ox": 0.5, "oy": 0.3}, "topTitle": "", "emph": [], "fix": {},
                "clips": [{"from": round(s["start"], 2), "to": round(s["end"], 2), "role": "-", "zoom": "auto"} for s in r["segments"]],
                "beats": []}
        (d / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    print("준비 끝:", d)
    print("\n".join(lines))


if __name__ == "__main__":
    main()
