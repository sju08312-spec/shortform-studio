"""받아쓰기(whisper)로 자막 만들기 — 인물이 직접 말하는 영상 클립, 녹음 파일, 내가 찍은 영상용
사용:
  python subs.py <프로젝트> --voice-cuts            # hasVoice 인 컷 전부 받아쓰기 → 자막 추가
  python subs.py <프로젝트> --cut c04               # 컷 하나만
  python subs.py <프로젝트> --file audio/x.mp3 --at 3.2
옵션: --model small(기본) | medium(더 정확, 느림) | base(빠름)   --max-chars 13   --replace (기존 자막 지우고 새로)
"""
import argparse, re
from common import project_dir, load, save
from tts import chunk


_models, _files = {}, {}


def transcribe(path, model_name, trim=0.0, length=None):
    """파일 하나는 한 번만 받아쓰고(같은 원본을 여러 컷이 나눠 쓰는 경우), 컷 구간의 단어만 골라 냄"""
    import whisper
    key = (str(path), model_name)
    if key not in _files:
        m = _models.get(model_name) or whisper.load_model(model_name)
        _models[model_name] = m
        r = m.transcribe(str(path), language="ko", word_timestamps=True, fp16=False)
        _files[key] = [{"text": w["word"].strip(), "start": w["start"], "end": w["end"]}
                       for seg in r["segments"] for w in seg.get("words", []) if w["word"].strip()]
    words = []
    for w in _files[key]:
        mid = (w["start"] + w["end"]) / 2 - trim
        if mid < 0 or (length is not None and mid >= length):
            continue
        s, e = max(0, w["start"] - trim), w["end"] - trim
        words.append({"text": w["text"], "start": s, "end": min(e, length) if length else e})
    return words


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("--voice-cuts", action="store_true")
    ap.add_argument("--cut")
    ap.add_argument("--file")
    ap.add_argument("--at", type=float, default=0.0)
    ap.add_argument("--model", default="small")
    ap.add_argument("--max-chars", type=int, default=13)
    ap.add_argument("--replace", action="store_true")
    a = ap.parse_args()

    d = project_dir(a.project)
    edit = load(d / "edit.json")
    subs = [] if a.replace else edit.setdefault("subtitles", [])

    jobs = []  # (파일, 영상 속 시작 초, 클립 앞 자르기, 길이)
    if a.file:
        jobs.append((d / a.file, a.at, 0.0, None))
    t = 0.0
    for c in edit["cuts"]:
        if (a.voice_cuts and c.get("hasVoice")) or (a.cut and c["id"] == a.cut):
            if c.get("source"):  # import_video 로 자른 컷 → 원본 전체 받아쓰기에서 해당 구간만
                jobs.append((d / c["source"], t, c["sourceStart"] + c.get("trimStart", 0.0), c["dur"]))
            else:
                jobs.append((d / c["src"], t, c.get("trimStart", 0.0), c["dur"]))
        t += c["dur"]
    if not jobs:
        raise SystemExit("받아쓸 게 없어요 (--voice-cuts / --cut / --file 중 하나)")

    for path, at, trim, length in jobs:
        words = transcribe(path, a.model, trim, length)
        lines = chunk(words, a.max_chars)
        print(f"{path.name}: {' / '.join(' '.join(w['text'] for w in l) for l in lines)}")
        for line in lines:
            text = re.sub(r"[,.]$", "", " ".join(w["text"] for w in line))
            subs.append({"text": text, "from": round(at + line[0]["start"], 2), "to": round(at + line[-1]["end"] + 0.12, 2)})

    subs.sort(key=lambda s: s["from"])
    for i in range(len(subs) - 1):
        if subs[i + 1]["from"] - subs[i]["to"] < 0.25:
            subs[i]["to"] = subs[i + 1]["from"]
    edit["subtitles"] = subs
    save(d / "edit.json", edit)
    print(f"자막 {len(subs)}줄 저장 — 받아쓰기는 틀릴 수 있으니 edit.json 에서 꼭 확인")


if __name__ == "__main__":
    main()
