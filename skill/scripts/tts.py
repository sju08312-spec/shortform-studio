"""나레이션 만들기 (무료 edge-tts) + 단어 타이밍으로 자막 자동 생성
사용:
  python tts.py <프로젝트> "주머니에 쏙, *곰돌이 손난로*." --at 19.5 --subs
  python tts.py <프로젝트> "..." --at 0 --voice InJoon --rate +8% --name narr_hook
옵션:
  --at     영상에서 이 나레이션이 시작하는 초
  --voice  SunHi(여, 기본) | InJoon(남) | Hyunsu(남, 다국어)
  --rate   말 빠르기 (+10% 빠르게, -10% 느리게)
  --subs   단어 타이밍으로 자막(subtitles)도 같이 넣기. *강조* 표시는 자막에만 남고 읽을 땐 빠져요
  --dry    edit.json 은 건드리지 않고 mp3만
"""
import argparse, asyncio, re
import edge_tts
from common import project_dir, load, save, probe_dur

VOICES = {"SunHi": "ko-KR-SunHiNeural", "InJoon": "ko-KR-InJoonNeural", "Hyunsu": "ko-KR-HyunsuMultilingualNeural"}


async def synth(text, voice, rate, pitch, out):
    c = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch, boundary="WordBoundary")
    words = []
    with open(out, "wb") as f:
        async for ch in c.stream():
            if ch["type"] == "audio":
                f.write(ch["data"])
            elif ch["type"] == "WordBoundary":
                words.append({"text": ch["text"], "start": ch["offset"] / 1e7, "end": (ch["offset"] + ch["duration"]) / 1e7})
    return words


def chunk(tokens, max_chars=13):
    """단어들을 자막 한 덩어리(최대 max_chars 글자)로 묶기. 문장부호에서 끊음"""
    lines, cur = [], []
    for t in tokens:
        plain = t["text"].replace("*", "")
        cur_len = sum(len(x["text"].replace("*", "")) + 1 for x in cur)
        if cur and cur_len + len(plain) > max_chars:
            lines.append(cur); cur = []
        cur.append(t)
        if re.search(r"[.,!?…~]$", plain):
            lines.append(cur); cur = []
    if cur:
        lines.append(cur)
    # "사람?" 처럼 짧은 꼬리 한 단어는 앞줄에 붙임 (한 줄이 너무 길어지지 않을 때만)
    merged = []
    for ln in lines:
        txt = "".join(x["text"].replace("*", "") for x in ln)
        if merged and len(ln) == 1 and len(txt) <= 3:
            prev = merged[-1]
            prev_len = sum(len(x["text"].replace("*", "")) + 1 for x in prev)
            if prev_len + len(txt) <= max_chars + 5 and not re.search(r"[.!?…]$", prev[-1]["text"]):
                prev.extend(ln); continue
        merged.append(ln)
    return merged


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("text")
    ap.add_argument("--at", type=float, default=0.0)
    ap.add_argument("--voice", default="SunHi")
    ap.add_argument("--rate", default="+0%")
    ap.add_argument("--pitch", default="+0Hz")
    ap.add_argument("--name", default=None)
    ap.add_argument("--vol", type=float, default=1.0)
    ap.add_argument("--subs", action="store_true")
    ap.add_argument("--max-chars", type=int, default=13)
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args()

    d = project_dir(a.project)
    edit = load(d / "edit.json")
    narr = edit.setdefault("audio", {}).setdefault("narration", [])
    name = a.name or f"narr{len(narr)+1:02d}"
    rel = f"audio/{name}.mp3"
    spoken = a.text.replace("*", "")
    words = asyncio.run(synth(spoken, VOICES.get(a.voice, a.voice), a.rate, a.pitch, d / rel))
    dur = probe_dur(d / rel)
    print(f"저장: {d/rel}  ({dur}초, 단어 {len(words)}개)")
    if a.dry:
        return

    narr[:] = [n for n in narr if n["src"] != rel]
    narr.append({"src": rel, "at": a.at, "vol": a.vol, "dur": dur, "text": spoken})

    if a.subs and words:
        orig = a.text.split()
        # 원문 단어(강조 표시 포함)와 타이밍 단어 수가 같으면 원문을 써서 *강조*·문장부호를 살림
        if len(orig) == len(words):
            for w, o in zip(words, orig):
                w["text"] = o
        subs = edit.setdefault("subtitles", [])
        for line in chunk(words, a.max_chars):
            text = " ".join(w["text"] for w in line)
            text = re.sub(r"[,.]$", "", text)  # 자막 끝 쉼표·마침표는 뺌
            subs.append({"text": text, "from": round(a.at + line[0]["start"], 2), "to": round(a.at + line[-1]["end"] + 0.12, 2)})
        # 다음 자막과 겹치지 않게, 사이 틈은 메우기
        subs.sort(key=lambda s: s["from"])
        for i in range(len(subs) - 1):
            gap = subs[i + 1]["from"] - subs[i]["to"]
            if gap < 0 or gap < 0.25:
                subs[i]["to"] = subs[i + 1]["from"]
        print(f"자막 {len(subs)}줄")
    save(d / "edit.json", edit)


if __name__ == "__main__":
    main()
