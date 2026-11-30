"""대본(script.md, 모션 표시 포함) + 받아쓰기(whisper.json) → plan.json  (4단계 AI 자체편집의 자동 부분)

아바타 영상이든, 대본대로 찍은 영상이든 "무슨 말을 할지 이미 아는" 경우에 쓴다.
대본의 글자와 받아쓰기 글자를 글자 단위로 맞춰서(difflib) 줄마다 시작·끝 시각, 모션 위치를 자동으로 찾는다.
자막은 대본 글자 그대로 나오므로 받아쓰기 오타가 없다.

script.md 형식 ─────────────────────────────
# 있는 놈들이 더한다
테마: info-yellow
상단제목: AI 잘 쓰는 사람들의 *공통점*
강조: 요행, 딸깍, 근육
BGM: bgm_귀여운로파이.mp3
얼굴: 0.5 0.27
---
[훅 zoom=1.22] {hook 있는 놈들이/더한다 | AI 교육 250명 해보고 알게 된 것} 있는 놈들이 더한다는 거예요.
[배경 whip] 올해 4월부터 {number 250 명+ | 함께한 비개발자} 250명 넘는 분들과 AI를 붙여 왔어요.
[핵심] {list 해본 사람은 안다} 그 사람들은 {item 걸리는 시간} 시간과 {item 드는 에너지} 에너지를 알아요.
[반전 flash] {keyword@1.8 요행 ❌ riser} 요행이 없다는 걸 알거든요.
[마무리] {cta 될 때까지/해봅시다 | 화이팅} 될 때까지 해봅시다.
─────────────────────────────────────────
- [역할 전환 zoom=숫자] : 전환 = cut|zoom|flash|whip
- {종류@길이 내용 | 보조 | …} : 바로 뒤에 오는 말이 나올 때 등장.  '/' = 줄바꿈, 끝에 riser 를 쓰면 라이저 효과음
  hook 글|태그 · keyword 글 · card 글|설명|이모지 · chapter 글 · emoji 😀 · number 250 명+|설명
  versus 왼쪽|왼쪽설명|오른쪽|오른쪽설명 · list 제목 (뒤따르는 {item 글} 들이 하나씩 켜짐) · cta 글|설명 (끝까지)

사용: python script_to_plan.py <프로젝트폴더>   (script.md, whisper.json 필요)
"""
import difflib, json, re, sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

MARK = re.compile(r"\{([a-z]+)(?:@([\d.]+))?\s*([^}]*)\}")
NORM = re.compile(r"[^\w]")


def parse_script(md: str):
    head, _, body = md.partition("\n---")
    meta = {}
    for ln in head.splitlines():
        if ln.startswith("#"):
            meta["title"] = ln.lstrip("# ").strip()
        elif ":" in ln:
            k, v = ln.split(":", 1); meta[k.strip()] = v.strip()
    lines = []
    for ln in body.splitlines():
        ln = ln.strip()
        if not ln or ln.startswith("//"):
            continue
        tag = re.match(r"\[([^\]]*)\]\s*", ln)
        role, opts = "-", {}
        if tag:
            parts = tag.group(1).split()
            role = parts[0] if parts else "-"
            for p in parts[1:]:
                if "=" in p:
                    k, v = p.split("=", 1); opts[k] = v
                else:
                    opts["trans"] = p
            ln = ln[tag.end():]
        marks, say = [], ""
        pos = 0
        for m in MARK.finditer(ln):
            say += ln[pos:m.start()]
            marks.append({"type": m.group(1), "dur": float(m.group(2)) if m.group(2) else None,
                          "args": [x.strip() for x in m.group(3).split("|")], "at_char": len(NORM.sub("", say))})
            pos = m.end()
        say += ln[pos:]
        say = re.sub(r"\s+", " ", say).strip()
        lines.append({"role": role, "opts": opts, "say": say, "marks": marks})
    return {"meta": meta, "lines": lines}


def beat_from(mk, t):
    a = [x.replace("/", "\n") for x in mk["args"]]
    riser = False
    if a and a[-1].endswith(" riser"):
        a[-1] = a[-1][:-6].strip(); riser = True
    if a and a[0].endswith(" riser"):
        a[0] = a[0][:-6].strip(); riser = True
    T, b = mk["type"], {"type": mk["type"], "at": round(t, 3)}
    g = lambda i, d="": a[i] if len(a) > i and a[i] else d
    if T == "hook": b.update(text=g(0), sub=g(1) or None, dur=mk["dur"] or 2.8)
    elif T == "keyword": b.update(text=g(0), dur=mk["dur"] or 1.6)
    elif T == "card": b.update(text=g(0), sub=g(1) or None, emoji=g(2) or None, dur=mk["dur"] or 2.6)
    elif T == "chapter": b.update(text=g(0), dur=mk["dur"] or 2.2)
    elif T == "emoji": b.update(text=g(0), dur=mk["dur"] or 1.5, x=0.8, y=0.2)
    elif T == "number":
        m = re.match(r"([\d,.]+)\s*(.*)", g(0, "0"))
        b.update(value=float(m.group(1).replace(",", "")), suffix=m.group(2), label=g(1) or None, dur=mk["dur"] or 2.3)
    elif T == "versus": b.update(left=g(0), leftSub=g(1) or None, right=g(2), rightSub=g(3) or None, dur=mk["dur"] or 4.5)
    elif T == "list": b.update(title=g(0), items=[], dur=mk["dur"])
    elif T == "cta": b.update(text=g(0), sub=g(1) or None, dur=mk["dur"] or 99)
    if riser:
        b["riser"] = True
    return {k: v for k, v in b.items() if v is not None}


def main(d: Path):
    sc = parse_script((d / "script.md").read_text(encoding="utf-8"))
    wj = json.loads((d / "whisper.json").read_text(encoding="utf-8"))
    words = [{"t": w["word"].strip(), "s": w["start"], "e": w["end"]} for s in wj["segments"] for w in s.get("words", []) if w["word"].strip()]
    # 받아쓰기 글자열 + 글자→단어 번호
    wchars, widx = "", []
    for i, w in enumerate(words):
        c = NORM.sub("", w["t"]); wchars += c; widx += [i] * len(c)
    schars, line_at = "", []
    for ln in sc["lines"]:
        line_at.append(len(schars)); schars += NORM.sub("", ln["say"])
    sm = difflib.SequenceMatcher(None, schars, wchars, autojunk=False)
    blocks = sm.get_matching_blocks()

    def s2w(ci, side="s"):
        """대본 글자 위치 → 받아쓰기 시각 (가장 가까운 맞은 글자 기준)"""
        best = None
        for b in blocks:
            if b.size == 0:
                continue
            if b.a <= ci < b.a + b.size:
                wi = widx[b.b + (ci - b.a)]; return words[wi][side]
            dist = b.a - ci if ci < b.a else ci - (b.a + b.size - 1)
            if best is None or dist < best[0]:
                j = b.b if ci < b.a else b.b + b.size - 1
                best = (dist, words[widx[j]][side])
        return best[1] if best else 0.0

    meta = sc["meta"]
    face = [float(x) for x in meta.get("얼굴", "0.5 0.3").split()]
    plan = {"title": meta.get("title", d.name), "source": "src.mp4", "whisper": "whisper.json",
            "theme": meta.get("테마", "info-yellow"), "face": {"ox": face[0], "oy": face[1]},
            "topTitle": meta.get("상단제목", ""), "topTitleFrom": float(meta.get("상단제목시작", 2.8)),
            "emph": [x.strip() for x in meta.get("강조", "").split(",") if x.strip()],
            "clips": [], "beats": []}
    if meta.get("BGM"):
        plan["bgm"] = "audio/" + meta["BGM"]; plan["bgmVol"] = float(meta.get("BGM볼륨", 0.06))
    cur_list = None
    for i, ln in enumerate(sc["lines"]):
        a = line_at[i]; L = len(NORM.sub("", ln["say"]))
        start, end = s2w(a, "s"), s2w(a + max(0, L - 1), "e")
        end = min(end, start + L / 3.5 + 1.0)   # 말하기 속도 하한(초당 3.5자)보다 길면 잘못 맞은 것
        clip = {"from": round(max(0, start - 0.05), 2), "to": round(end + 0.1, 2), "role": ln["role"], "text": ln["say"], "zoom": "auto"}
        if "trans" in ln["opts"]: clip["trans"] = ln["opts"]["trans"]
        if "zoom" in ln["opts"]: clip["zoom"] = float(ln["opts"]["zoom"])
        plan["clips"].append(clip)
        for mk in ln["marks"]:
            t = s2w(a + mk["at_char"], "s")
            if mk["type"] == "item" and cur_list is not None:
                cur_list["items"].append({"at": round(t, 3), "text": " ".join(mk["args"])})
                continue
            b = beat_from(mk, t)
            if b["type"] == "list":
                cur_list = b
            if b["type"] == "cta":
                b.pop("dur"); b["until"] = round(words[-1]["e"], 2)
            plan["beats"].append(b)
    cl = plan["clips"]        # 한 줄이 다음 줄 시작을 넘지 않게
    for c, n in zip(cl, cl[1:]):
        if n["from"] > c["from"] and c["to"] > n["from"]:
            c["to"] = round(n["from"] + 0.05, 2)
    for b in plan["beats"]:   # 리스트 길이 = 마지막 항목 + 2초
        if b["type"] == "list" and not b.get("dur"):
            last = max([it["at"] for it in b["items"]] + [b["at"]])
            b["until"] = round(last + 2.0, 2); b.pop("dur", None)
    # TOP10 레퍼런스에서 "이 구조로 새 대본"으로 만든 프로젝트면, 그 릴스의 스타일 묶음(pack)을 같이 적용
    pj = d / "project.json"
    pack = (json.loads(pj.read_text(encoding="utf-8")).get("pack") or {}) if pj.exists() else {}
    if pack:
        axes = json.loads((Path(__file__).parent / "library" / "axes.json").read_text(encoding="utf-8"))
        for ax in ("디자인", "컷", "자막", "효과음", "음악"):   # 디자인 먼저 (자막 스타일이 덮어쓸 수 있게)
            o = axes.get(ax, {}).get("options", {}).get(pack.get(ax, ""))
            for k, v in (o or {}).get("patch", {}).items():
                if isinstance(v, dict):
                    plan[k] = {**plan.get(k, {}), **v}
                elif v is None:
                    plan.pop(k, None)
                else:
                    plan[k] = v
            if o:
                plan.setdefault("applied", {})[ax] = pack[ax]
    (d / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"plan.json 만듦 — 줄 {len(plan['clips'])}개 · 모션 {len(plan['beats'])}개 · 일치율 {sm.ratio():.0%}")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
