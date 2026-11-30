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
    "media": [("whoosh", -0.05, 0.4)],   # 다른 스킬로 만든 효과 영상 끼워 넣기
    "bubble": [("pop", 0.0, 0.42)],      # 말풍선
}

GAP = 0.35      # 이보다 긴 쉼은 잘라냄
MINPIECE = 0.8  # 이보다 짧은 말 조각은 이웃과 이어 붙임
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
    # 단어 가운데가 구간 안에 있으면 그 구간 단어 (받아쓰기 시각이 앞뒤로 번져 있어서 '통째로 안에'만 보면 단어가 빠짐)
    return [w for w in words if a - 0.02 <= (w["s"] + w["e"]) / 2 <= b + 0.02]


# ── 소리 기준 컷 (2026-11-30): 받아쓰기 단어 시각은 쉼이 단어 안에 묻혀 부정확 → 실제 소리 크기로 말/쉼을 찾아 거기서 자른다
HOP = 0.01          # 10ms 마다 소리 크기
HEAD, TAIL = 0.08, 0.14   # 말 시작 전 · 말 끝난 뒤 남기는 여유 (숨 쉬듯 자연스럽게)
DB = None           # 10ms 소리 크기(dB) — 쉼이 없을 때 '음절 사이 가장 조용한 순간'을 찾는 데 씀


def quietest(t, win=0.15):
    """근처에 쉼이 없을 때: ±win 안에서 소리가 가장 작은 순간 (음절 사이)."""
    if DB is None:
        return t
    i = int(round(t / HOP)); w = int(win / HOP)
    lo, hi = max(0, i - w), min(len(DB), i + w + 1)
    if hi <= lo:
        return t
    return (lo + int(DB[lo:hi].argmin())) * HOP


def speech_mask(proj: Path, src: str):
    """원본 오디오 → 10ms 단위 '말하는 중' 여부 (캐시: _speech.npz). 실패하면 None (예전 단어 기준으로)."""
    global DB
    try:
        import numpy as np, subprocess
        f = proj / src
        cache = proj / "_speech.npz"
        if cache.exists() and cache.stat().st_mtime >= f.stat().st_mtime:
            z = np.load(cache)
            if "db" in z:
                DB = z["db"]
                return z["m"]
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], capture_output=True, check=True).stdout
        x = np.frombuffer(raw, np.int16).astype(np.float32)
        n = int(16000 * HOP)
        x = x[: len(x) // n * n].reshape(-1, n)
        db = 20 * np.log10(np.sqrt((x ** 2).mean(1)) + 1e-3)
        floor, peak = np.percentile(db, 12), np.percentile(db, 95)
        m = db > floor + 0.32 * (peak - floor)
        # 짧은 끊김(<120ms)은 말로 메우고, 아주 짧은 잡음(<50ms)은 쉼으로
        def runs(v):
            out, i = [], 0
            while i < len(v):
                j = i
                while j < len(v) and v[j] == v[i]:
                    j += 1
                out.append((v[i], i, j)); i = j
            return out
        for val, i, j in runs(m):
            if not val and j - i < 12 and i > 0 and j < len(m):
                m[i:j] = True
        for val, i, j in runs(m):
            if val and j - i < 5:
                m[i:j] = False
        np.savez_compressed(cache, m=m, db=db.astype(np.float32))
        DB = db
        return m
    except Exception as e:
        print("⚠ 소리 분석을 못 해서 받아쓰기 기준으로 잘라요:", str(e)[:120])
        return None


def snap_start(m, t, win=0.6):
    """구간 시작: 말 한가운데면 그 말이 시작한 곳으로, 쉼이면 다음 말 직전으로 (모두 HEAD 여유)."""
    i = int(round(t / HOP)); i = max(0, min(i, len(m) - 1)); w = int(win / HOP)
    if m[i]:
        k = i
        while k > 0 and m[k - 1] and i - k < w:
            k -= 1
        return max(0.0, k * HOP - HEAD) if i - k < w else quietest(t)
    k = i
    while k < len(m) - 1 and not m[k] and k - i < w:
        k += 1
    return max(0.0, k * HOP - HEAD) if m[k] else t


def snap_end(m, t, win=0.8):
    """구간 끝: 말 한가운데면 그 말이 끝날 때까지 늘리고, 쉼이면 마지막 말 끝 뒤로 (모두 TAIL 여유)."""
    i = int(round(t / HOP)); i = max(0, min(i, len(m) - 1)); w = int(win / HOP)
    if m[i]:
        k = i
        while k < len(m) - 1 and m[k + 1] and k - i < w:
            k += 1
        return (k + 1) * HOP + TAIL if k - i < w else quietest(t)
    k = i
    while k > 0 and not m[k - 1] and i - k < w:
        k -= 1
    return k * HOP + TAIL if k > 0 and m[k - 1] else t


def cut_fillers(m, parts, ws, fillers, nrm):
    """'음·어·그' 같은 머뭇거림과 바로 반복된 말을 잘라 냄. 그 말이 앞뒤 쉼으로 떨어진 짧은 소리 덩어리(0.7초 이하)일 때만 — 붙어 있으면 건드리지 않음."""
    cuts = []
    for i, w in enumerate(ws):
        t = nrm(w["t"])
        rep = i + 1 < len(ws) and t and t == nrm(ws[i + 1]["t"])
        if not t or not (t in fillers or rep):
            continue
        k = int(((w["s"] + w["e"]) / 2) / HOP)
        if k >= len(m) or not m[k]:
            continue
        a = k
        while a > 0 and m[a - 1]:
            a -= 1
        b = k
        while b < len(m) - 1 and m[b + 1]:
            b += 1
        if (b - a + 1) * HOP <= 0.7 and sum(1 for x in ws if a * HOP <= (x["s"] + x["e"]) / 2 <= (b + 1) * HOP) == 1:
            cuts.append((a * HOP - 0.02, (b + 1) * HOP + 0.02))
    for ca, cb in cuts:
        nxt = []
        for pa, pb in parts:
            if cb <= pa or ca >= pb:
                nxt.append([pa, pb]); continue
            if ca - pa > 0.15:
                nxt.append([pa, ca])
            if pb - cb > 0.15:
                nxt.append([cb, pb])
        parts = nxt
    if cuts:
        print(f"  머뭇거림·반복 {len(cuts)}곳 잘라 냄")
    return parts


def natural_breaks(m, a, b, min_chunk, ends=()):
    """[a,b] 안에서 말이 쉬는 곳(0.2초 이상 조용) 중, 양쪽이 min_chunk 초 이상 남는 곳. 문장 끝(whisper 구간 끝)이면 가산점."""
    if m is None:
        return []
    i0, i1 = int(a / HOP), min(int(b / HOP), len(m))
    runs, k = [], None
    for i in range(i0, i1):
        if not m[i]:
            k = i if k is None else k
        elif k is not None:
            if (i - k) * HOP >= 0.2:
                runs.append(((k + i) / 2 * HOP, (i - k) * HOP))
            k = None
    best = None
    for t, ln in runs:
        if t - a < min_chunk or b - t < min_chunk:
            continue
        score = ln + (0.5 if any(abs(t - e) < 0.35 for e in ends) else 0)
        if best is None or score > best[1]:
            best = (t, score)
    if not best:
        return []
    t = best[0]
    return natural_breaks(m, a, t, min_chunk, ends) + [t] + natural_breaks(m, t, b, min_chunk, ends)


def split_static(segs, min_chunk, zpair, m=None, ends=()):
    """긴 구간은 초를 정하지 않고, 말이 쉬는 곳·문장이 끝나는 곳에서만 확대를 바꿈 (소리는 이어 둠). 그런 곳이 없으면 그대로."""
    out = []
    for s in segs:
        cuts = natural_breaks(m, s["from"], s["to"], min_chunk, ends) if s["to"] - s["from"] > 2 * min_chunk else []
        if not cuts:
            out.append(s); continue
        pts = [s["from"], *cuts, s["to"]]
        for j in range(len(pts) - 1):
            c = dict(s)
            c["from"], c["to"], c["at"] = round(pts[j], 3), round(pts[j + 1], 3), round(s["at"] + pts[j] - s["from"], 3)
            if j > 0:
                c["cont"] = True; c["trans"] = "cut"
                z0 = s.get("zoom") or 1
                other = zpair[1] if abs(z0 - zpair[0]) < abs(z0 - zpair[1]) else zpair[0]
                c["zoom"] = other if j % 2 else z0   # 1.10 ↔ 1.25 번갈아
            if j < len(pts) - 2:
                c["contNext"] = True
            out.append(c)
    return out


def merge_short(parts, min_piece):
    """min_piece 초보다 짧은 말 조각은 따로 자르지 않고 가까운 이웃과 이어 붙임 (사이의 숨도 같이 남음)."""
    parts = [list(p) for p in parts]
    changed = True
    while changed and len(parts) > 1:
        changed = False
        for i, (pa, pb) in enumerate(parts):
            if pb - pa >= min_piece:
                continue
            gl = pa - parts[i - 1][1] if i > 0 else 1e9
            gr = parts[i + 1][0] - pb if i + 1 < len(parts) else 1e9
            if gl <= gr:
                parts[i - 1][1] = pb
            else:
                parts[i + 1][0] = pa
            del parts[i]; changed = True
            break
    return parts


def speech_parts(m, a, b, gap):
    """[a,b] 안에서 gap 초보다 긴 쉼만 잘라 낸 말 덩어리들 (덩어리마다 HEAD/TAIL 여유)."""
    i0, i1 = int(a / HOP), min(int(b / HOP), len(m))
    parts, start, sil = [], None, 0
    for i in range(i0, i1):
        if m[i]:
            if start is None:
                start = i
            elif sil * HOP > gap:
                parts.append([start * HOP, (i - sil) * HOP]); start = i
            sil = 0
        elif start is not None:
            sil += 1
    if start is not None:
        parts.append([start * HOP, (i1 - sil) * HOP])
    return [[max(a, p - HEAD), min(b, q + TAIL)] for p, q in parts]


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
    global GAP, MAXCH, MINPIECE
    GAP = R.get("gap", GAP); MAXCH = R.get("maxch", MAXCH)
    zpair = R.get("zoomPair", [1.0, 1.16]); sfxk = R.get("sfxVol", 1.0)
    # 📏 내 편집 규칙 (항상 적용, 위키/규칙/편집규칙.json) — 끈 규칙은 건너뜀
    try:
        import rules as RULES
        RU = RULES.active()
    except Exception as e:
        print("⚠ 편집 규칙을 못 읽었어요:", str(e)[:100]); RU = {}
    if "clean" in RU:
        GAP = RU["clean"].get("params", {}).get("gap", GAP)
        MINPIECE = RU["clean"].get("params", {}).get("minPiece", MINPIECE)
    if "change3s" in RU:
        MAXCH = RU["change3s"].get("params", {}).get("maxch", MAXCH)
    if "zoom" in RU:
        zpair = RU["zoom"].get("params", {}).get("zoomPair", zpair)
    if plan.get("zoomPair"):   # 프로젝트에서 정한 확대 쌍이 규칙보다 우선 (예: 흔들림 싫음 → 1.12↔1.18)
        zpair = plan["zoomPair"]
    FILLERS = set(RU["clean"].get("params", {}).get("fillers", [])) if "clean" in RU else set()
    NRM = lambda x: re.sub(r"[^\w]", "", x)
    if RU:
        print("📏 편집 규칙 " + str(len(RU)) + "개 적용")
    fixes = plan.get("fix", {})
    emph = set(plan.get("emph", []))
    face = plan.get("face", {"ox": 0.5, "oy": 0.32})

    # ── 1·2. 구간 다듬기 + 줌
    segs, mapping = [], []   # mapping: (src_a, src_b, out_a)
    out_t, zi = 0.0, 0
    sm = speech_mask(proj, plan["source"]) if plan.get("cutBy", "sound") == "sound" else None
    TS = plan.get("transStyle") or {}   # 🎥 전환·카메라 항목 (보관함·편집의 리서치로 고름)
    for ci, c in enumerate(plan["clips"]):
        a, b = float(c["from"]), float(c["to"])
        ws = words_in(words, a, b)
        parts = []
        if sm is not None:
            # 소리 기준: 컷 시작·끝을 말이 실제로 시작·끝나는 곳에 붙이고, 그 안의 긴 쉼(GAP 초 넘게)만 잘라 냄
            a2, b2 = snap_start(sm, a), snap_end(sm, b)
            parts = speech_parts(sm, a2, b2, GAP) if c.get("tighten", True) else [[a2, b2]]
            parts = parts or [[a2, b2]]
            if FILLERS and c.get("tighten", True):
                parts = cut_fillers(sm, parts, ws, FILLERS, NRM)
            parts = merge_short(parts, MINPIECE)
        elif c.get("tighten", True) and ws:
            cur = [max(a, ws[0]["s"] - PAD), None]
            for w0, w1 in zip(ws, ws[1:]):
                if w1["s"] - w0["e"] > GAP:
                    cur[1] = min(b, w0["e"] + PAD + 0.04); parts.append(cur); cur = [w1["s"] - PAD, None]
            cur[1] = min(b, ws[-1]["e"] + PAD + 0.08); parts.append(cur)
        else:
            parts = [[a, b]]
        for pi, (pa, pb) in enumerate(parts):
            # 바로 앞 구간과 원본에서 이어지는데 겹치면(소리 기준으로 양쪽이 늘어나서) 겹친 만큼 빼기 — 안 그러면 "운영하면서서" 처럼 반복됨
            if segs and segs[-1]["from"] <= pa < segs[-1]["to"]:
                pa = segs[-1]["to"]
            if pb - pa < 0.12:
                continue
            z = c.get("zoom", "auto")
            if z == "auto":
                z = zpair[zi % 2]; zi += 1
            if pi == 0 and "trans" not in c and ci > 0 and TS:
                prev_role = (plan["clips"][ci - 1].get("role") or "-")
                changed = (c.get("role") or "-") != prev_role and (c.get("role") or "-") != "-"
                trans = TS.get("onRoleChange", TS.get("default", "cut")) if changed else TS.get("default", "cut")
            else:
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
                o = s0["at"] + (max(w["s"], s0["from"]) - s0["from"])
                cw.append({"t": w["t"], "s": round(o, 3), "e": round(s0["at"] + (min(w["e"], s0["to"]) - s0["from"]), 3)})
        if ci in override and cw:   # 고쳐 쓴 문장을 실제 말한 단어 시각에 글자 단위로 맞춤
            cw = align_tokens(override[ci].split(), cw)
        for w in cw:
            for k, v in fixes.items():
                w["t"] = w["t"].replace(k, v)
            clean = re.sub(r"[.,!?~]", "", w["t"])
            cem = emph | set(plan["clips"][ci].get("emph", []))   # 컷마다 강조어 추가 가능
            if clean in cem or any(x in clean for x in cem if len(x) >= 2):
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

    SR_ = dict(SFX_RULES)
    for k, v in (plan.get("sfxRules") or {}).items():
        if not k.startswith("_") and isinstance(v, list):
            SR_[k] = [tuple(x) for x in v if isinstance(x, (list, tuple)) and len(x) == 3]
    MS = plan.get("mediaStyle") or {}   # 🖼 자료 보여 주는 스타일 기본값 (자료마다 따로 적은 게 있으면 그게 우선)
    for b in plan.get("beats", []):
        b = dict(b)
        if b.get("type") == "media":
            for k, v in MS.items():
                b.setdefault(k, v)
        s = to_out(find(b.pop("src") if "src" in b else b.pop("at"))) + float(b.pop("shift", 0))
        dur = float(b.pop("dur", 1.6))
        if "srcEnd" in b or "until" in b:
            dur = to_out(find(b.pop("srcEnd") if "srcEnd" in b else b.pop("until"))) - s
        if "items" in b:
            b["items"] = [{"text": it["text"], "at": round(to_out(find(it.get("src", it.get("at")))), 3)} for it in b["items"]]
        riser = b.pop("riser", False)
        b["s"], b["e"] = round(max(0, s), 3), round(min(total, s + dur), 3)
        beats.append(b)
        for (name, off, vol) in SR_.get(b["type"], []):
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
        if s0["trans"] in ("flash", "whip", "zoom", "glide") and s0["at"] > 0.1:
            tn = (plan.get("sfxRules") or {}).get("_trans") or ("whoosh" if s0["trans"] != "flash" else "swipe")
            if tn != "none":
                sfx.append({"name": tn, "at": s0["at"] - 0.05, "vol": 0.35, "_t": 1})
    sfx = sorted([x for x in sfx if 0 <= x["at"] < total], key=lambda x: x["at"])
    # 너무 촘촘한 효과음은 뺀다 (0.18초 안에 두 개면 뒤엣것 제거)
    if R.get("sfx") == "off":
        sfx = []
    for x in sfx:
        x["vol"] = round(x["vol"] * sfxk, 3)
    thin = []
    for x in sfx:
        if thin and x["at"] - thin[-1]["at"] < 0.18:
            if thin[-1].get("_t") and not x.get("_t"):   # 전환 휙 소리보다 그 장면의 효과음(동전·딩 등)을 살림
                thin[-1] = x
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

    # 🖤 편집점 편집기에서 되돌려 가져온 편집 (완성 영상 기준 초) — 있으면 자동 편집보다 우선
    ei = plan.get("editorImport")
    if ei:
        if ei.get("total") and abs(ei["total"] - total) > 0.3:
            print(f"⚠ 편집기에서 가져온 편집은 길이 {ei['total']:.1f}초 기준인데 지금은 {total:.1f}초예요. 스튜디오에서 컷을 바꿨다면 편집기를 '다시 가져오기' 하세요.")
        if ei.get("captions"):
            pg = []
            for c in ei["captions"]:
                toks = [t for t in re.split(r"(\*\*.+?\*\*|\s+)", c["text"]) if t and not t.isspace()]
                n, dur = max(1, len(toks)), max(0.25, c["e"] - c["s"])
                ws = [{"t": t.strip("*"), "s": round(c["s"] + dur * k / n, 3), "e": round(c["s"] + dur * (k + 1) / n, 3), **({"em": True} if t.startswith("**") else {})} for k, t in enumerate(toks)]
                pg.append({"s": round(c["s"], 3), "e": round(c["e"], 3), "words": ws})
        if ei.get("beats") is not None:
            beats = [b for b in ei["beats"] if b.get("s", 0) < total]
        if ei.get("sfx") is not None:
            audio["sfx"] = [x for x in ei["sfx"] if x["at"] < total]
        cams = ei.get("camera") or []
        for sg in segs:   # 점프컷마다 그 시각의 편집기 줌 키프레임
            k = next((c for c in cams if abs(c["t"] - sg["at"]) < 0.06), None)
            if k:
                sg["zoom"] = round(k.get("scale", 1), 3)
                if k.get("ax") is not None: sg["ox"] = round(k["ax"] / 1080, 3)
                if k.get("ay") is not None: sg["oy"] = round(k["ay"] / 1920, 3)
        print(f"🖤 편집기에서 가져온 편집 사용 중 ({ei.get('from', '')})")

    # 🔊 직접편집에서 손으로 고친 효과음 (완성 영상 기준 초) — 있으면 자동·가져온 효과음 대신 이걸 씀
    man = plan.get("sfxManual")
    if man is not None:
        lst = []
        for x in man:
            name = re.sub(r"[^\w-]", "", str(x.get("name", "")))
            src = SFX_DIR / f"{name}.wav"
            if not name or not src.exists() or not (0 <= float(x.get("at", -1)) < total):
                continue
            dst = proj / "audio" / "sfx" / f"{name}.wav"
            if not dst.exists():
                dst.parent.mkdir(parents=True, exist_ok=True); shutil.copy(src, dst)
            lst.append({"src": f"audio/sfx/{name}.wav", "at": round(float(x["at"]), 3), "vol": round(float(x.get("vol", 0.45)), 3)})
        audio["sfx"] = sorted(lst, key=lambda x: x["at"])
        print(f"🔊 직접 고친 효과음 {len(lst)}개 사용 중")

    theme = dict(THEMES[plan.get("theme") or R.get("theme", "info-yellow")])
    theme.update(R.get("themeOverride", {}))
    for rid in ("brand", "emblock"):
        if rid in RU:
            theme.update(RU[rid].get("params", {}).get("theme", {}))
    theme.update(plan.get("themeOverride", {}))
    # 내려받은 글꼴(Pretendard·SUIT·Wanted Sans)을 쓰면 프로젝트 fonts/ 로 복사 (미리보기·렌더 둘 다 여기서 읽음)
    LOCAL_FONTS = {"Pretendard": "Pretendard", "SUIT": "SUIT", "WantedSans": "WantedSans"}
    used = {theme.get("capFont"), theme.get("punchFont")} & set(LOCAL_FONTS)
    for key in used:
        for w in ("SemiBold", "Bold", "ExtraBold"):
            src = SP.STUDIO / "글꼴" / f"{LOCAL_FONTS[key]}-{w}.woff2"
            dst = proj / "fonts" / src.name
            if src.exists() and not dst.exists():
                dst.parent.mkdir(exist_ok=True); shutil.copy(src, dst)
            elif not src.exists():
                print(f"⚠ 글꼴 파일이 없어요: {src} (숏폼스튜디오/글꼴 폴더 확인)")
    talk = {
        "title": plan.get("title", proj.name), "fps": 30, "src": plan["source"], "total": total,
        "segs": [{k: v for k, v in s.items() if k != "clip"} for s in (split_static(segs, RU["change3s"].get("params", {}).get("minChunk", 2.0), zpair, sm, [float(x["end"]) for x in wj["segments"]]) if "change3s" in RU else segs)],
        "pages": pg, "beats": beats, "theme": theme,
        "progress": plan.get("progress", True), "grade": plan.get("grade", "contrast(1.05) saturate(1.08)"),
    }
    if plan.get("topTitle"):
        talk["topTitle"] = {"text": plan["topTitle"], "from": plan.get("topTitleFrom", 0)}
    talk["audio"] = audio
    try:
        v = make_voice(proj, plan["source"], talk["segs"])
        if v:
            talk["audio"]["voice"] = v   # 엔진은 이 한 줄 음성을 틀고, 컷 영상 소리는 끔 (컷마다 소리가 밀려 메아리처럼 겹치던 문제)
    except Exception as e:
        print("⚠ 음성 트랙을 못 만들어서 컷 영상 소리를 그대로 씀:", str(e)[:160])
    (proj / "talk.json").write_text(json.dumps(talk, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"완성 길이 {total:.1f}초 · 점프컷 {len(segs)}개 · 자막 {len(pg)}화면 · 모션 {len(beats)}개 · 효과음 {len(thin)}개")
    # 사람이 읽는 확인용 자막 목록
    lines = [f"{p['s']:6.2f}  " + " ".join(("*" + w['t'] + "*") if w.get("em") else w["t"] for w in p["words"]) for p in pg]
    (proj / "자막확인.txt").write_text("\n".join(lines), encoding="utf-8")


def make_voice(proj, source, segs):
    """완성 순서대로 원본 소리를 정확히 잘라 이어 붙인 음성 한 줄 (audio/_voice_<해시>.wav).
    컷 경계는 12ms 짧게 페이드(딸깍 소리 방지), 소리가 이어진 조각(cont) 사이는 페이드 없음. 컷이 그대로면 다시 안 만듦."""
    import hashlib, subprocess
    key = json.dumps([[round(s["from"], 3), round(s["to"], 3)] for s in segs])
    h = hashlib.md5((source + key).encode()).hexdigest()[:10]
    rel = f"audio/_voice_{h}.wav"
    out = proj / rel
    if out.exists():
        return rel
    (proj / "audio").mkdir(exist_ok=True)
    F = 0.012
    parts, labels = [], []
    for i, s in enumerate(segs):
        d = s["to"] - s["from"]
        fx = f"atrim=start={s['from']:.4f}:end={s['to']:.4f},asetpts=PTS-STARTPTS"
        if not s.get("cont"):
            fx += f",afade=t=in:st=0:d={F}"
        if not s.get("contNext"):
            fx += f",afade=t=out:st={max(0, d - F):.4f}:d={F}"
        parts.append(f"[0:a]{fx}[a{i}]")
        labels.append(f"[a{i}]")
    fc = ";".join(parts) + ";" + "".join(labels) + f"concat=n={len(segs)}:v=0:a=1[v]"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(proj / source), "-filter_complex", fc,
                    "-map", "[v]", "-ar", "48000", "-ac", "2", str(out)], check=True)
    for old in (proj / "audio").glob("_voice_*.wav"):
        if old != out:
            old.unlink(missing_ok=True)
    return rel


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
