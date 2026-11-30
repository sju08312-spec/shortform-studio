"""편집 목록 내보내기 — 프리미어·다빈치 리졸브·파이널컷에서 이어서 편집할 수 있게
    python talk/export_edl.py <프로젝트폴더>

만드는 것 (out/ 폴더):
  <제목>.edl   CMX3600 EDL — 점프컷(원본 src.mp4 의 어느 구간을 어떤 순서로) · 30fps
  <제목>.srt   자막 (완성 영상 기준 시각)
쓰는 법: 편집 프로그램에서 EDL 가져오기 → 원본 영상을 물어보면 프로젝트의 src.mp4 선택 → SRT 는 자막 트랙으로 가져오기.
줌·모션그래픽·효과음은 EDL 에 담기지 않아요 (컷 순서와 길이만). 그것까지 원하면 스튜디오에서 렌더한 mp4 를 쓰세요.
"""
import json, re, sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass


def tc(sec, fps):
    f = int(round(sec * fps))
    return f"{f // (3600 * fps):02d}:{f // (60 * fps) % 60:02d}:{f // fps % 60:02d}:{f % fps:02d}"


def srt_t(sec):
    ms = int(round(sec * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def main():
    d = Path(sys.argv[1]).resolve()
    talk = json.loads((d / "talk.json").read_text(encoding="utf-8"))
    fps = int(talk.get("fps", 30))
    title = re.sub(r'[\\/:*?"<>|]', "", talk.get("title") or d.name) or "edit"
    src = talk.get("src", "src.mp4")
    out = d / "out"; out.mkdir(exist_ok=True)

    lines = [f"TITLE: {title}", "FCM: NON-DROP FRAME", ""]
    # 프레임 단위로 이어 붙임 (초 반올림 때문에 1프레임씩 벌어지거나 겹치지 않게)
    F = lambda sec: int(round(sec * fps))
    T = lambda f: tc(f / fps, fps)
    rec = 0
    for i, s in enumerate(talk["segs"], 1):
        a, b = F(s["from"]), F(s["to"])
        lines.append(f"{i:03d}  AX       AA/V  C        {T(a)} {T(b)} {T(rec)} {T(rec + b - a)}")
        lines.append(f"* FROM CLIP NAME: {Path(src).name}")
        if s.get("zoom") and abs(s["zoom"] - 1) > 0.01:
            lines.append(f"* COMMENT: ZOOM {round(s['zoom'] * 100)}%")   # 옛 편집 프로그램이 한글 주석에서 멈추지 않게 영어로
        lines.append("")
        rec += b - a
    (out / f"{title}.edl").write_text("\r\n".join(lines), encoding="utf-8")

    srt = []
    for i, p in enumerate(talk.get("pages", []), 1):
        text = " ".join(w["t"] for w in p["words"])
        srt += [str(i), f"{srt_t(p['s'])} --> {srt_t(p['e'])}", text, ""]
    (out / f"{title}.srt").write_text("\r\n".join(srt), encoding="utf-8-sig")
    print(f"✓ out/{title}.edl (컷 {len(talk['segs'])}개, {talk['total']:.1f}초) · out/{title}.srt (자막 {len(talk.get('pages', []))}줄)")
    print(f"  편집 프로그램에서 EDL 을 열고, 원본은 {d / src} 를 고르세요.")


if __name__ == "__main__":
    main()
