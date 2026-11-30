"""6단계 마무리 — 최종 영상 점검 + 업로드 준비물
  - 음량(LUFS)·최대 피크 측정 (릴스/쇼츠 권장 -14 LUFS 안팎, 피크 -1 dB 이하)
  - 길이 체크 (릴스 90초, 쇼츠 3분 이하 권장 범위 안내)
  - 커버 이미지: 훅 화면(0.8초) → out/cover.jpg
  - 업로드 문구 초안: 제목·첫 줄 훅·해시태그 자리 → out/업로드문구.txt
  - 자막 전체 텍스트 → out/자막전체.txt (캡션·검색용)
사용: python finish.py <프로젝트폴더> [영상파일]
"""
import json, re, subprocess, sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass


def main():
    d = Path(sys.argv[1]).resolve()
    outs = sorted((d / "out").glob("*_v*.mp4"), key=lambda p: p.stat().st_mtime)
    v = Path(sys.argv[2]) if len(sys.argv) > 2 else (outs[-1] if outs else None)
    if not v or not v.exists():
        sys.exit("최종 렌더 파일이 없어요. 먼저 최종 렌더를 하세요.")
    talk = json.loads((d / "talk.json").read_text(encoding="utf-8"))
    plan = json.loads((d / "plan.json").read_text(encoding="utf-8"))
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(v), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="ignore")
    lufs = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    peak = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", r.stderr)
    dur = talk["total"]
    print(f"영상: {v.name}")
    print(f"길이 {dur:.1f}초 — " + ("릴스·쇼츠 모두 OK" if dur <= 90 else "릴스 90초 초과 → 쇼츠용이거나 더 줄이기"))
    if lufs:
        L = float(lufs[-1]); P = float(peak[-1]) if peak else 0
        tip = "적당" if -16 <= L <= -12 else ("작음 → 목소리 키우기" if L < -16 else "큼 → 줄이기")
        print(f"음량 {L:.1f} LUFS ({tip}) · 최대 피크 {P:.1f} dBFS" + (" ⚠ 찢어질 수 있음" if P > -0.5 else ""))
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "0.9", "-i", str(v), "-frames:v", "1", "-q:v", "2", str(d / "out" / "cover.jpg")])
    words = " ".join(w["t"] for p in talk["pages"] for w in p["words"])
    (d / "out" / "자막전체.txt").write_text(words, encoding="utf-8")
    hook = next((b.get("text", "") for b in talk["beats"] if b["type"] == "hook"), plan.get("title", ""))
    cta = next((b.get("text", "") for b in talk["beats"] if b["type"] == "cta"), "")
    tags = " ".join("#" + re.sub(r"\s", "", e) for e in plan.get("emph", [])[:5])
    txt = f"""{hook.replace(chr(10), ' ')}

(본문 2~3줄: 영상 핵심 요약)

{cta.replace(chr(10), ' ')}

{tags} #숏폼 #릴스
"""
    (d / "out" / "업로드문구.txt").write_text(txt, encoding="utf-8")
    # 🎵 인스타 오디오: 인스타 앱에서 올릴 때만 고를 수 있음 (파일로 받아 넣는 건 안 됨) → 올리기 전 체크리스트
    has_bgm = bool(talk.get("audio", {}).get("bgm"))
    sfx_n = len(talk.get("audio", {}).get("sfx", []))
    music = f"""인스타그램 오디오 넣는 법 (인스타 앱에서 올릴 때)
1. {'지금 영상에 편집기 배경음악이 들어 있어요. 인스타 음악을 쓸 거면 직접편집에서 BGM 을 (없음)으로 바꾸고 다시 렌더하세요 — 음악이 두 개 겹쳐요.' if has_bgm else '지금 영상엔 배경음악이 없어요 (목소리 + 효과음 ' + str(sfx_n) + '개). 인스타 음악을 얹기 좋아요.'}
2. 릴스 만들기 → 영상 선택 → '오디오' → 검색 또는 '추천·인기'에서 고르기
3. '볼륨' 에서 원본 소리(내 목소리)는 100, 음악은 10~20 정도로 — 말이 묻히지 않게
4. 마음에 드는 구간을 영상 처음에 맞추기 (훅 0~2초에 음악이 튀지 않게)
"""
    (d / "out" / "인스타오디오_안내.txt").write_text(music, encoding="utf-8")
    print("커버:", d / "out" / "cover.jpg")
    print("업로드 문구 초안:", d / "out" / "업로드문구.txt")
    print("인스타 오디오 안내:", d / "out" / "인스타오디오_안내.txt", "(배경음악 " + ("있음 — 인스타 음악 쓸 거면 끄기" if has_bgm else "없음") + ")")


if __name__ == "__main__":
    main()
