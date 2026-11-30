"""plan.json (사람/Claude가 쓰는 편집 기획) → talk.json (Remotion 'talk' 컴포지션 입력)

하는 일
  1. clips(원본 구간, 완성 순서대로)를 단어 타이밍으로 다시 다듬음: 0.35초 넘는 쉼은 잘라 점프컷으로
  2. 점프컷마다 줌을 번갈아(1.0 ↔ 1.16) 줘서 화면이 계속 살아 있게
  3. whisper 단어 → 완성 영상 시간으로 옮겨 자막 페이지(한 화면 2~3어절) 만들기, 강조어 색칠, 오타 고치기
  4. beats(모션그래픽)의 원본 시각 → 완성 시각으로 변환
  5. 효과음 자동 배치 (훅=impact, 카드=whoosh, 키워드=pop, 리스트=click, 숫자=tick+ding, CTA=ding …)

사용: python build_talk.py <프로젝트폴더>
"""
import json, re, shutil, sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

import sys as _s; from pathlib import Path as _P; _s.path.insert(0, str(_P(__file__).resolve().parent.parent))
import studio_paths as SP   # PC마다 다른 경로 (~/.shortform-studio.json)
SFX_DIR = SP.SOUND / "synth"

THEMES = {
    # 정보 전달: 노랑 하이라이트 + 검정 (Hormozi 계열)
    "info-yellow": {"accent": "#FFE14D", "accent2": "#FF5A36", "ink": "#111111", "paper": "#FFFFFF", "capFont": "NotoSansKR", "punchFont": "BlackHanSans", "capSize": 68, "capY": 0.74},
    # 귀여운/라이프: 핑크 + 민트
    "cute-pink": {"accent": "#FF8CC6", "accent2": "#29C7A4", "ink": "#2A1A24", "paper": "#FFF6FB", "capFont": "Jua", "punchFont": "Jua", "capSize": 74, "capY": 0.74},
    # 뉴스·팩트형: 검정·흰·빨강
    "mono-red": {"accent": "#FF3B30", "accent2": "#111111", "ink": "#111111", "paper": "#FFFFFF", "capFont": "NotoSansKR", "punchFont": "BlackHanSans", "capSize": 66, "capY": 0.74, "capStyle": "boxline"},
    # 스토리텔링 감성: 베이지·브라운, 둥근 고딕
    "warm-story": {"accent": "#FFC98B", "accent2": "#8A5A3B", "ink": "#2B1D14", "paper": "#FFF7EC", "capFont": "GowunDodum", "punchFont": "DoHyeon", "capSize": 66, "capY": 0.76, "capStyle": "karaoke"},
    # 다크 시네마틱: 라임 + 퍼플
    "bold-lime": {"accent": "#C6FF3D", "accent2": "#6B4CFF", "ink": "#0E0E0E", "paper": "#F4F4F4", "capFont": "NotoSansKR", "punchFont": "DoHyeon", "capSize": 70, "capY": 0.74},
}

# 편집 스타일 레시피 (보관함에서 누르면 plan.json 의 "recipe" 가 바뀜). 근거: 01_레퍼런스_3축.md
RECIPES = json.loads((Path(__file__).parent / "library" / "recipes.json").read_text(encoding="utf-8")) if (Path(__file__).parent / "library" / "recipes.json").exists() else {}
RECIPES = {k: v.get("settings", {}) for k, v in RECIPES.items()}

SFX_RULES = {  # beat type → [(효과음, 시점 오프셋, 볼륨)]
    "hook": [("impact", 0.0, 0.55)],
    "keyword": [("pop", 0.0, 0.5)],
    "card": [("whoosh", -0.08, 0.45)],
    "list": [("swipe", 0.0, 0.4)],
    "chapter": [("swipe", 0.0, 0.4)],
    "emoji": [("pop", 0.0, 0.4)],
    "number": [("tick", 0.05, 0.35), ("tick", 0.2, 0.35), ("tick", 0.35, 0.35), ("ding", 0.6, 0.35)],
    "versus": [("whoosh", 0.0, 0.4), ("impact", 0.36, 0.35)],
    "cta": [("ding", 0.0, 0.4)],
    "split": [("whoosh", -0.05, 0.45)],
}

GAP = 0.35      # 이보다 긴 쉼은 잘라냄
PAD = 0.06      # 잘린 단어 앞뒤 여유
MAXCH = 11      # 자막 한 화면 최대 글자 수(공백 제외)
GLUE_NEXT = {"수", "것", "거", "게", "걸", "건", "때", "적", "줄", "데", "뿐", "만큼", "가지", "가지를", "가지가", "번째는", "번째", "있는", "있을까", "있을", "없는", "있다는", "했는데", "합니다", "했어요", "해요"}
GLUE_PREV = {"세", "두", "첫", "한", "내", "그", "이", "제", "저", "될", "할", "알", "볼", "갈", "더", "안", "잘", "좀", "다", "또"}


def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def align_tokens(toks, cw):
    """고쳐 쓴 어절(toks)마다 받아쓰기 단어(cw, 완성 시각)의 실제 시각을 붙인다. 글자 단위 difflib 매칭, 못 맞춘 글자는 앞뒤로 보간."""
    import difflib
    N = lambda x: re.sub(r"[^\w]", "", x)
    wch, wt = "", []
    for w in cw:
        c = N(w["t"]) or "_"
        for k in range(len(c)):   # 단어 안에서 글자 시각을 고르게
            wt.append(w["s"] + (w["e"] - w["s"]) * k / len(c))
        wch += c
    tch, tpos = "", []
    for i, t in enumerate(toks):
        tpos.append(len(tch)); tch += N(t) or "_"
    m = [None] * len(tch)
    for b in difflib.SequenceMatcher(None, tch, wch, autojunk=False).get_matching_blocks():
        for k in range(b.size):
            m[b.a + k] = wt[b.b + k]
    s0, e0 = cw[0]["s"], cw[-1]["e"]
    known = [(i, v) for i, v in enumerate(m) if v is not None]
    for i in range(len(m)):
        if m[i] is None:
            prev = max([k for k in known if k[0] < i], default=(-1, s0), key=lambda k: k[0])
            nxt = min([k for k in known if k[0] > i], default=(len(m), e0), key=lambda k: k[0])
            m[i] = prev[1] + (nxt[1] - prev[1]) * (i - prev[0]) / max(1, nxt[0] - prev[0])
    out = []
    for i, t in enumerate(toks):
        s = m[tpos[i]]
        e = m[tpos[i + 1]] if i + 1 < len(toks) else e0
        out.append({"t": t, "s": round(s, 3), "e": round(max(e, s + 0.08), 3)})
    return out


def words_in(words, a, b):
    return [w for w in words if w["s"] >= a - 0.05 and w["e"] <= b + 0.05]


def main(proj: Path):
    plan = load(proj / "plan.json")
    wj = load(proj / plan.get("whisper", "whisper.json"))
    words = []
    for seg in wj["segments"]:
        for w in seg.get("words", []):
            t = w["word"].strip()
            if t:
                words.append({"t": t, "s": float(w["start"]), "e": float(w["end"])})

    R = {**RECIPES.get(plan.get("recipe", ""), {}), **plan.get("recipeOverride", {})}
    global GAP, MAXCH
    GAP = R.get("gap", GAP); MAXCH = R.get("maxch", MAXCH)
    zpair = R.get("zoomPair", [1.0, 1.16]); sfxk = R.get("sfxVol", 1.0)
    fixes = plan.get("fix", {})
    emph = set(plan.get("emph", []))
    face = plan.get("face", {"ox": 0.5, "oy": 0.32})

    # ── 1·2. 구간 다듬기 + 줌
    segs, mapping = [], []   # mapping: (src_a, src_b, out_a)
    out_t, zi = 0.0, 0
    for ci, c in enumerate(plan["clips"]):
        a, b = float(c["from"]), float(c["to"])
        ws = words_in(words, a, b)
        parts = []
        if c.get("tighten", True) and ws:
            cur = [max(a, ws[0]["s"] - PAD), None]
            for w0, w1 in zip(ws, ws[1:]):
                if w1["s"] - w0["e"] > GAP:
                    cur[1] = min(b, w0["e"] + PAD + 0.04); parts.append(cur); cur = [w1["s"] - PAD, None]
            cur[1] = min(b, ws[-1]["e"] + PAD + 0.08); parts.append(cur)
        else:
            parts = [[a, b]]
        for pi, (pa, pb) in enumerate(parts):
            if pb - pa < 0.12:
                continue
            z = c.get("zoom", "auto")
            if z == "auto":
                z = zpair[zi % 2]; zi += 1
            trans = c.get("trans", "cut") if pi == 0 else "cut"
            segs.append({"from": round(pa, 3), "to": round(pb, 3), "at": round(out_t, 3), "zoom": z,
                         "ox": c.get("ox", face["ox"]), "oy": c.get("oy", face["oy"]), "trans": trans, "clip": ci})
            mapping.append((pa, pb, out_t))
            out_t += pb - pa
    total = round(out_t, 3)

    def to_out(t, clip=None):
        """원본 시각 → 완성 시각 (그 원본 시각이 들어간 첫 구간 기준). 잘린 쉼에 있으면 다음 구간 시작으로."""
        best = None
        for (pa, pb, oa) in mapping:
            if pa - 0.001 <= t <= pb + 0.001:
                return oa + (t - pa)
            if t < pa and (best is None or pa < best[0]):
                best = (pa, oa)
        return best[1] if best else total

    # ── 3. 자막
    pages = []
    override = {i: c["text"] for i, c in enumerate(plan["clips"]) if c.get("text")}
    for ci, c in enumerate(plan["clips"]):
        if c.get("noCaption"):
            continue
        cw = []
        for (s0) in [s for s in segs if s["clip"] == ci]:
            for w in words_in(words, s0["from"], s0["to"]):
                o = s0["at"] + (w["s"] - s0["from"])
                cw.append({"t": w["t"], "s": round(o, 3), "e": round(s0["at"] + (min(w["e"], s0["to"]) - s0["from"]), 3)})
        if ci in override and cw:   # 고쳐 쓴 문장을 실제 말한 단어 시각에 글자 단위로 맞춤
            cw = align_tokens(override[ci].split(), cw)
        for w in cw:
            for k, v in fixes.items():
                w["t"] = w["t"].replace(k, v)
            clean = re.sub(r"[.,!?~]", "", w["t"])
            if clean in emph or any(x in clean for x in emph if len(x) >= 2):
                w["em"] = True
            w["t"] = re.sub(r"[.,]$", "", w["t"])
        # 페이지 나누기
        cur, n = [], 0
        for i, w in enumerate(cw):
            L = len(w["t"])
            gap = (w["s"] - cur[-1]["e"]) if cur else 0
            # 한국어 끊김 방지: 의존명사·짧은 말 앞에서 안 끊고, 관형어/수사 뒤에서 안 끊음
            glue = bool(cur) and (re.sub(r"[^\w]", "", w["t"]) in GLUE_NEXT or cur[-1]["t"] in GLUE_PREV) and n + L <= MAXCH + 4
            if cur and not glue and (n + L > MAXCH or len(cur) >= 3 or gap > 0.25):
                pages.append(cur); cur, n = [], 0
            cur.append(w); n += L
            if re.search(r"[.?!]$", w["t"]):
                pages.append(cur); cur, n = [], 0
        if cur:
            pages.append(cur)
    pg = []
    for i, p in enumerate(pages):
        s = p[0]["s"]
        e = p[-1]["e"] + 0.15
        if i + 1 < len(pages):
            e = min(e, pages[i + 1][0]["s"])
        for w in p:
            w["t"] = w["t"].rstrip(".")
        pg.append({"s": round(s, 3), "e": round(max(e, s + 0.25), 3), "words": p})

    # ── 4. 모션그래픽
    beats, sfx = [], []
    kept = [w for s0 in segs for w in words_in(words, s0["from"], s0["to"])]

    def find(anchor):
        """'스토리텔링 OS' 처럼 말한 단어로 위치 찾기 → 원본 시각. 숫자면 그대로."""
        if isinstance(anchor, (int, float)):
            return float(anchor)
        toks = [re.sub(r"[^\w]", "", x) for x in str(anchor).split()]
        for i in range(len(kept)):
            ok = all(i + j < len(kept) and toks[j] and toks[j] in re.sub(r"[^\w]", "", kept[i + j]["t"]) for j in range(len(toks)))
            if ok:
                return kept[i]["s"]
        raise SystemExit(f"모션 위치를 못 찾았어요: '{anchor}' (남긴 컷 안에 그 말이 있는지 확인)")

    for b in plan.get("beats", []):
        b = dict(b)
        s = to_out(find(b.pop("src") if "src" in b else b.pop("at"))) + float(b.pop("shift", 0))
        dur = float(b.pop("dur", 1.6))
        if "srcEnd" in b or "until" in b:
            dur = to_out(find(b.pop("srcEnd") if "srcEnd" in b else b.pop("until"))) - s
        if "items" in b:
            b["items"] = [{"text": it["text"], "at": round(to_out(find(it.get("src", it.get("at")))), 3)} for it in b["items"]]
        riser = b.pop("riser", False)
        b["s"], b["e"] = round(max(0, s), 3), round(min(total, s + dur), 3)
        beats.append(b)
        for (name, off, vol) in SFX_RULES.get(b["type"], []):
            sfx.append({"name": name, "at": b["s"] + off, "vol": vol})
        if b["type"] in ("list", "split") and b.get("items"):
            for it in b["items"]:
                sfx.append({"name": "click", "at": it["at"], "vol": 0.5})
        if b["type"] == "card":
            sfx.append({"name": "swipe", "at": b["e"] - 0.15, "vol": 0.3})
        if riser:
            sfx.append({"name": "riser", "at": b["s"] - 1.15, "vol": 0.28})
    # 가운데 영역 그래픽끼리 겹치면 앞의 것을 다음 것 시작에서 끝냄 (이모지·챕터·카드는 따로 놂)
    mid = sorted([b for b in beats if b["type"] in ("hook", "keyword", "list", "number", "versus", "cta")], key=lambda b: b["s"])
    for a1, a2 in zip(mid, mid[1:]):
        if a1["e"] > a2["s"]:
            a1["e"] = round(max(a1["s"] + 0.3, a2["s"]), 3)
    for s0 in segs:
        if s0["trans"] in ("flash", "whip", "zoom") and s0["at"] > 0.1:
            sfx.append({"name": "whoosh" if s0["trans"] != "flash" else "swipe", "at": s0["at"] - 0.05, "vol": 0.35})
    sfx = sorted([x for x in sfx if 0 <= x["at"] < total], key=lambda x: x["at"])
    # 너무 촘촘한 효과음은 뺀다 (0.18초 안에 두 개면 뒤엣것 제거)
    if R.get("sfx") == "off":
        sfx = []
    for x in sfx:
        x["vol"] = round(x["vol"] * sfxk, 3)
    thin = []
    for x in sfx:
        if thin and x["at"] - thin[-1]["at"] < 0.18:
            continue
        thin.append(x)

    (proj / "audio" / "sfx").mkdir(parents=True, exist_ok=True)
    for x in thin:
        dst = proj / "audio" / "sfx" / f"{x['name']}.wav"
        if not dst.exists():
            shutil.copy(SFX_DIR / f"{x['name']}.wav", dst)
    audio = {"sfx": [{"src": f"audio/sfx/{x['name']}.wav", "at": round(x["at"], 3), "vol": x["vol"]} for x in thin],
             "voiceVol": plan.get("voiceVol", 1.0)}
    if plan.get("bgm") or R.get("bgm"):
        plan.setdefault("bgm", R.get("bgm")); plan.setdefault("bgmVol", R.get("bgmVol", 0.07))
        dst = proj / plan["bgm"]
        if not dst.exists() and (SFX_DIR.parent / dst.name).exists():
            dst.parent.mkdir(parents=True, exist_ok=True); shutil.copy(SFX_DIR.parent / dst.name, dst)
        audio["bgm"] = {"src": plan["bgm"], "vol": plan.get("bgmVol", 0.07)}

    theme = dict(THEMES[plan.get("theme") or R.get("theme", "info-yellow")])
    theme.update(R.get("themeOverride", {}))
    theme.update(plan.get("themeOverride", {}))
    talk = {
        "title": plan.get("title", proj.name), "fps": 30, "src": plan["source"], "total": total,
        "segs": [{k: v for k, v in s.items() if k != "clip"} for s in segs],
        "pages": pg, "beats": beats, "theme": theme,
        "progress": plan.get("progress", True), "grade": plan.get("grade", "contrast(1.05) saturate(1.08)"),
    }
    if plan.get("topTitle"):
        talk["topTitle"] = {"text": plan["topTitle"], "from": plan.get("topTitleFrom", 0)}
    talk["audio"] = audio
    (proj / "talk.json").write_text(json.dumps(talk, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"완성 길이 {total:.1f}초 · 점프컷 {len(segs)}개 · 자막 {len(pg)}화면 · 모션 {len(beats)}개 · 효과음 {len(thin)}개")
    # 사람이 읽는 확인용 자막 목록
    lines = [f"{p['s']:6.2f}  " + " ".join(("*" + w['t'] + "*") if w.get("em") else w["t"] for w in p["words"]) for p in pg]
    (proj / "자막확인.txt").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
