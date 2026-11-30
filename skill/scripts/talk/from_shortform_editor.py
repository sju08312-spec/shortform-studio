"""「나만의 숏폼 편집기」(검은 화면)에서 고친 것을 숏폼 스튜디오 편집안으로 되돌려 가져오기.

    python talk/from_shortform_editor.py <프로젝트폴더>          # 가져오기 (plan.json 백업 후 plan.editorImport 에 저장)
    python talk/from_shortform_editor.py <프로젝트폴더> --off    # 가져온 편집 끄기 (스튜디오 원래 자동 편집으로)

비교 기준: <프로젝트>/편집기/보낸편집안.json (보낼 때의 edit.json + 원래 비트)
  · 자막: 하나라도 글자·시간이 바뀌었으면 편집기 자막 전체를 씀 (안 바뀌었으면 스튜디오 자동 자막 그대로)
  · 위 글자: 안 바뀐 건 스튜디오 원래 모션(VS·리스트·숫자 등) 그대로 · 시간만 바뀌면 시간만 · 글자가 바뀌면 큰 제목으로 · 지운 건 빼고 · 새로 넣은 건 추가
  · 카메라 줌·효과음: 편집기 것으로
  · 스튜디오에서 못 그리는 편집기 전용 요소(앱·터미널·말풍선 등)는 목록으로 알려 주고 건너뜀
결과는 plan.json 의 "editorImport" 에 (완성 영상 기준 초) — build_talk.py 가 이걸 우선해서 씀.
"""
import argparse, json, re, shutil, sys, time
from pathlib import Path


def rd(p, d=None):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except Exception:
        return d


def star(t):  # 편집기 **강조** → 스튜디오 *강조*
    return re.sub(r"\*\*(.+?)\*\*", r"*\1*", t or "")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("proj")
    ap.add_argument("--off", action="store_true")
    a = ap.parse_args()
    proj = Path(a.proj).resolve()
    pf = proj / "plan.json"
    plan = rd(pf)
    if plan is None:
        sys.exit("plan.json 이 없어요")
    shutil.copy(pf, proj / "plan.json.bak")
    if a.off:
        plan.pop("editorImport", None)
        pf.write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
        print("가져온 편집을 껐어요 (스튜디오 자동 편집으로 돌아감)")
        return

    comp = proj / "편집기" / "video" / "main"
    edit = rd(comp / "edit.json")
    if not edit:
        sys.exit("편집기 파일이 없어요. 먼저 직접편집에서 「편집기 열기」를 해 주세요.")
    sent = rd(proj / "편집기" / "보낸편집안.json")
    if not sent:   # 예전에 만든 편집기라 '보낸 모습'이 없으면 → 지금 스튜디오 편집안으로 똑같이 다시 계산해서 비교 기준으로
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import to_shortform_editor as TO
        talk = rd(proj / "talk.json", {}) or {}
        th = talk.get("theme") or {}
        sent = {"edit": {"captions": TO.captions(talk, th), "overlays": TO.overlays(talk, th, comp, proj), "camera": TO.camera(talk)},
                "beats": talk.get("beats", []), "total": talk.get("total")}
        print("(보낸 기록이 없어서 지금 스튜디오 편집안을 기준으로 비교했어요)")
    E0, B0 = sent["edit"], sent["beats"]
    total = edit.get("duration") or sent.get("total")
    notes, skipped = [], []

    # ── 자막
    key = lambda c: (round(c["start"], 2), round(c["end"], 2), c.get("text", "").strip())
    caps_changed = [key(c) for c in edit.get("captions", [])] != [key(c) for c in E0.get("captions", [])]
    captions = [{"s": round(c["start"], 3), "e": round(c["end"], 3), "text": c.get("text", "")} for c in sorted(edit.get("captions", []), key=lambda c: c["start"])] if caps_changed else None
    notes.append(f"자막: {'편집기에서 고친 ' + str(len(captions)) + '개 사용' if caps_changed else '안 바뀜 (스튜디오 자막 그대로)'}")

    # ── 위 글자 → 비트
    orig = {o["id"]: o for o in E0.get("overlays", [])}
    now = {o["id"]: o for o in edit.get("overlays", [])}
    beats, kept, moved, changed, added, removed = [], 0, 0, 0, 0, 0
    for i, b in enumerate(B0):
        oid = f"ov{i + 1}"
        if oid not in orig:          # 편집기로 안 보냈던 비트(=그릴 방법이 없던 것)는 그대로 둠
            beats.append(b); kept += 1; continue
        if oid not in now:
            removed += 1; continue
        o0, o1 = orig[oid], now[oid]
        nb = dict(b)
        if (round(o1["start"], 2), round(o1["end"], 2)) != (round(o0["start"], 2), round(o0["end"], 2)):
            nb["s"], nb["e"] = round(o1["start"], 3), round(o1["end"], 3); moved += 1
        if (o1.get("text") or "") != (o0.get("text") or "") or (o1.get("emoji") or "") != (o0.get("emoji") or ""):
            changed += 1
            if b["type"] == "emoji":
                nb["text"] = o1.get("emoji", b.get("text"))
            elif b["type"] == "chapter":
                nb["text"] = o1.get("text", "")
            else:   # 글자가 바뀐 큰 글자는 큰 제목(title)으로
                nb = {"type": "title", "s": nb["s"], "e": nb["e"], "text": star(o1.get("text", "")), "y": round((o1.get("y") or 860) / 1920, 3)}
                if b.get("sub"):
                    nb["sub"] = b["sub"]
        sub0, sub1 = orig.get(oid + "s"), now.get(oid + "s")
        if b["type"] == "hook" and sub0:
            if not sub1:
                nb.pop("sub", None)
            elif sub1.get("text") != sub0.get("text"):
                nb["sub"] = sub1.get("text", "")
        beats.append(nb)
    known = set(orig)
    for oid, o in now.items():
        if oid in known or oid.endswith("s") and oid[:-1] in known:
            continue
        k, s, e = o.get("kind"), round(o["start"], 3), round(o["end"], 3)
        if k in ("headline", "title"):
            beats.append({"type": "title", "s": s, "e": e, "text": star(o.get("text", "")), "y": round((o.get("y") or 860) / 1920, 3)}); added += 1
        elif k == "chapter":
            beats.append({"type": "chapter", "s": s, "e": e, "text": o.get("text", "")}); added += 1
        elif k == "emoji":
            beats.append({"type": "emoji", "s": s, "e": e, "text": o.get("emoji", "✨"), "x": round((o.get("x") or 810) / 1080, 3), "y": round((o.get("y") or 576) / 1920, 3), "size": o.get("size", 200)}); added += 1
        elif k == "screen" and o.get("src") and (comp / o["src"]).exists():
            dst = proj / "자료" / Path(o["src"]).name
            dst.parent.mkdir(exist_ok=True); shutil.copy(comp / o["src"], dst)
            beats.append({"type": "media", "s": s, "e": e, "file": f"자료/{dst.name}", "mode": "full"}); added += 1
        else:
            skipped.append(f"{k} ({s:.1f}초)")
    beats.sort(key=lambda b: b["s"])
    notes.append(f"위 글자: 시간 바꿈 {moved} · 글자 바꿈 {changed} · 새로 {added} · 지움 {removed} (나머지는 스튜디오 원래 모션 그대로)")

    # ── 카메라 줌 · 효과음
    camera = sorted(edit.get("camera", []), key=lambda k: k["t"])
    sfx = []
    (proj / "audio" / "sfx").mkdir(parents=True, exist_ok=True)
    for x in edit.get("sfx", []):
        src = comp / x.get("file", "")
        if not src.exists():
            continue
        dst = proj / "audio" / "sfx" / src.name
        if not dst.exists():
            shutil.copy(src, dst)
        sfx.append({"src": f"audio/sfx/{src.name}", "at": round(x["start"], 3), "vol": x.get("volume", 0.4)})
    notes.append(f"카메라 줌 {len(camera)}개 · 효과음 {len(sfx)}개 (편집기 것으로)")
    if edit.get("effects"):
        skipped += [f"효과 {e.get('type')} ({e.get('start', 0):.1f}초)" for e in edit["effects"]]

    plan["editorImport"] = {"from": time.strftime("%Y-%m-%d %H:%M"), "total": total, "captions": captions, "beats": beats, "camera": camera, "sfx": sfx}
    pf.write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    print("편집기에서 가져왔어요 ✓")
    for n in notes:
        print(" ·", n)
    if skipped:
        print(" · 스튜디오에서 못 그려서 건너뛴 것 (편집기에는 남아 있어요):", ", ".join(skipped[:12]) + (" …" if len(skipped) > 12 else ""))


if __name__ == "__main__":
    main()
