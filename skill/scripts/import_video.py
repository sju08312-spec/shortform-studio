"""내가 찍은/받은 영상을 프로젝트로 가져와 편집: 말 없는 구간 자르기 → 세로(9:16) → 받아쓰기 자막
사용:
  python import_video.py <프로젝트> <영상.mp4> [--clean] [--noise -35] [--min-silence 0.45] [--keep 0.12] [--no-cut]
  --clean        잡음 줄이고 소리 크기 고르게 (-14 LUFS, 릴스 기준)
  --noise        이 dB보다 작으면 '말 없음'으로 봄 (기본 -35, 시끄러운 곳이면 -30)
  --min-silence  이 초보다 길게 조용하면 자름 (기본 0.45)
  --keep         자른 곳 앞뒤로 남길 여유 (기본 0.12초 — 말끝이 잘리지 않게)
  --no-cut       자르지 않고 통째로 한 컷
가로 영상은 렌더할 때 가운데를 기준으로 세로로 꽉 채워져요 (양옆이 잘림). 사람이 한쪽에 치우쳐 있으면 check.py 로 꼭 확인.
이어서: python subs.py <프로젝트> --voice-cuts   → python render.py <프로젝트> --sheet
"""
import argparse, re, shutil, subprocess
from pathlib import Path
from common import project_dir, load, save, probe_dur


def silences(path, noise, min_sil):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-af", f"silencedetect=noise={noise}dB:d={min_sil}", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="ignore")
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", r.stderr)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", r.stderr)]
    return list(zip(starts, ends + [None] * (len(starts) - len(ends))))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("video")
    ap.add_argument("--clean", action="store_true")
    ap.add_argument("--noise", type=float, default=-35)
    ap.add_argument("--min-silence", type=float, default=0.45)
    ap.add_argument("--keep", type=float, default=0.12)
    ap.add_argument("--no-cut", action="store_true")
    a = ap.parse_args()

    d = project_dir(a.project)
    src = Path(a.video).resolve()
    (d / "clips").mkdir(exist_ok=True)
    dst = d / "clips" / f"src_{len(list((d/'clips').glob('src_*')))+1:02d}.mp4"
    if a.clean:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-af", "afftdn=nf=-25,loudnorm=I=-14:TP=-1.5:LRA=11",
                        "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-c:a", "aac", "-b:a", "192k", str(dst)], check=True)
        print("잡음 줄이기·소리 크기 맞춤 완료")
    else:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-c:v", "libx264", "-crf", "18", "-preset", "veryfast",
                        "-c:a", "aac", "-b:a", "192k", str(dst)], check=True)
    total = probe_dur(dst)

    keep = [(0.0, total)]
    if not a.no_cut:
        sil = silences(dst, a.noise, a.min_silence)
        keep, t = [], 0.0
        for s, e in sil:
            s2 = s + a.keep
            if s2 - t > 0.25:
                keep.append((t, s2))
            t = max(t, (e if e is not None else total) - a.keep)
        if total - t > 0.25:
            keep.append((t, total))
        print(f"말 없는 구간 {len(sil)}곳 → {sum(e-s for s, e in sil if e):.1f}초 잘라냄")

    edit = load(d / "edit.json")
    # 템플릿 빈 컷(이미지 없는 자리)은 지우고 영상 컷으로 채움
    edit["cuts"] = [c for c in edit["cuts"] if (d / c["src"]).exists()]
    base = len(edit["cuts"])
    # 구간마다 짧은 클립 파일로 잘라 둠 (긴 원본 하나를 여러 컷이 같이 쓰면 렌더 소리 합치기가 실패함)
    for i, (s, e) in enumerate(keep):
        cid = f"v{base+i+1:02d}"
        seg = d / "clips" / f"cut_{dst.stem}_{cid}.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{s:.3f}", "-i", str(dst), "-t", f"{e-s:.3f}",
                        "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-c:a", "aac", "-b:a", "192k", str(seg)], check=True)
        edit["cuts"].append({"id": cid, "src": seg.relative_to(d).as_posix(), "dur": round(min(e - s, probe_dur(seg)), 3),
                             "hasVoice": True, "motion": "none", "transition": "cut",
                             # 받아쓰기는 원본 전체로 한 번 해야 정확해서, 원본 위치를 같이 적어 둠
                             "source": dst.relative_to(d).as_posix(), "sourceStart": round(s, 3)})
    save(d / "edit.json", edit)
    print(f"컷 {len(keep)}개 추가 · 최종 {sum(e-s for s, e in keep):.1f}초 (원본 {total:.1f}초)")


if __name__ == "__main__":
    main()
