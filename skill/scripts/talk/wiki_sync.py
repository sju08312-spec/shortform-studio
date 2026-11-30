"""나만의 숏폼 위키 — 모든 프로젝트·보관함을 연결된 문서로 모아 저장하고 (git → 비공개 GitHub 저장소) 피드백을 스킬로 만든다.

    python talk/wiki_sync.py            # 문서 다시 만들기 + 커밋 + (원격이 있으면) 올리기
    python talk/wiki_sync.py --no-push  # 올리기 없이
    python talk/wiki_sync.py --feedback "자막 테두리 너무 두꺼운 건 싫다" [--project 이름] [--tag 디자인]
    python talk/wiki_sync.py --save-project 이름 --parts all           # 마무리에서 "전 과정 정리"
    python talk/wiki_sync.py --save-project 이름 --parts design,motion # 고른 것만
    python talk/wiki_sync.py --remove-project 이름                      # 위키에서 빼기
  영상은 사용자가 마무리에서 고른 것만 들어간다 (자동으로 아무거나 넣지 않음).

위키 폴더: <숏폼스튜디오>/위키
  README.md          첫 화면 (목차 · 쓰는 법)
  영상/<프로젝트>/    README.md(요약·인터뷰·디자인·모션·자료·피드백) + 분석.md · 기획추천.md 원문 + 썸네일
  디자인/            글꼴.md · 자막스타일.md · 모션.md  (어느 영상에 무엇을 썼는지)
  자료/자료.md       찾은 자료와 출처 전부
  레퍼런스/          요즘릴스.md · 내레퍼런스.md · 추천받은것.md
  피드백/피드백.md    ← 사용자 것 (덮어쓰지 않고 한 줄씩 추가만)
  메모/              ← 사용자 것 (자유롭게)
  wiki.json          검색용 목록
피드백은 ~/.claude/skills/my-shortform-feedback/SKILL.md 로도 만들어서, 기획·편집할 때마다 Claude 가 불러와 반영한다.
"""
import argparse, json, re, shutil, subprocess, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import studio_paths as SP

STUDIO = SP.STUDIO
ROOT = STUDIO / "프로젝트"
LIB = STUDIO / "보관함"
WIKI = STUDIO / "위키"
SKILL_DIR = Path.home() / ".claude" / "skills" / "my-shortform-feedback"
NOW = time.strftime("%Y-%m-%d %H:%M")
FB = WIKI / "피드백" / "피드백.md"
SAVED = WIKI / "영상목록.json"   # {프로젝트: {"parts": [...], "saved": 날짜}} — 마무리에서 사용자가 고른 영상만
PARTS = {"summary": "영상 요약·분석", "interview": "기획 인터뷰", "plan": "기획 추천·맡기기 결과", "design": "쓴 디자인 (글꼴·자막)",
         "motion": "쓴 모션·훅", "materials": "자료·출처", "refs": "추천받은 레퍼런스", "feedback": "이 영상 피드백", "thumb": "장면 썸네일"}
FB_HEAD = "# 피드백 모음\n\n> 영상을 만들며 남긴 '좋았다 / 별로였다 / 다음엔 이렇게'. 한 줄에 하나, 날짜 · 프로젝트 · 태그.\n> 이 파일은 사람이 쓴 기록이라 자동으로 덮어쓰지 않아요. 앱 채팅에 \"이건 별로야\"처럼 말하면 여기 추가돼요.\n\n"

THEME_KEYS = ["recipe", "theme", "capLook", "capStyle", "capFont", "punchFont", "titleFx", "motion", "capWeight", "accent", "capColor", "capSize", "capY"]
BEAT_NAME = {"hook": "훅 큰 제목", "keyword": "키워드", "card": "전체 화면 카드", "list": "체크리스트", "chapter": "챕터 태그", "emoji": "이모지",
             "number": "숫자 카운트업", "versus": "VS 비교", "cta": "CTA", "split": "위아래 나누기", "media": "자료 띄우기", "title": "큰 제목(타이포 모션)"}


def rd_json(p, d=None):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except Exception:
        return d


def rd(p):
    try:
        return Path(p).read_text(encoding="utf-8")
    except Exception:
        return ""


def section(md, title):
    m = re.search(rf"^##\s*{re.escape(title)}.*?\n(.*?)(?=^##\s|\Z)", md, re.S | re.M)
    return m.group(1).strip() if m else ""


def esc(s):
    return str(s).replace("|", "\\|").replace("\n", " ")


def write(path: Path, text: str, owned=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    if owned and path.exists():
        return
    path.write_text(text, encoding="utf-8")


def feedback_lines():
    if not FB.exists():
        write(FB, FB_HEAD)
    return [l for l in rd(FB).splitlines() if l.startswith("- ")]


def add_feedback(text, project="", tag=""):
    feedback_lines()
    line = f"- {time.strftime('%Y-%m-%d')}" + (f" · [{project}](../영상/{project}/README.md)" if project else "") + (f" · #{tag}" if tag else "") + f" — {text.strip()}\n"
    with open(FB, "a", encoding="utf-8") as f:
        f.write(line)
    print("피드백 저장:", line.strip())


def project_page(name: str, d: Path, fb, parts):
    on = lambda k: k in parts
    plan = rd_json(d / "plan.json", {}) or {}
    talk = rd_json(d / "talk.json", {}) or {}
    meta = rd_json(d / "project.json", {}) or {}
    iv = rd_json(d / "인터뷰.json", {}) or {}
    ana = rd(d / "분석.md")
    th = {**(talk.get("theme") or {}), **(plan.get("themeOverride") or {})}
    if plan.get("recipe"):
        th["recipe"] = plan["recipe"]
    if plan.get("theme"):
        th["theme"] = plan["theme"]
    beats = talk.get("beats") or []
    outs = sorted(p.name for p in (d / "out").glob("*_v*.mp4")) if (d / "out").exists() else []
    mats = rd_json(d / "자료" / "목록.json", []) or []
    mplan = rd_json(d / "자료계획.json", []) or []
    recs = rd_json(d / "추천.json", []) or []

    pdir = WIKI / "영상" / name
    if pdir.exists():
        shutil.rmtree(pdir)   # 고른 것만 남도록 매번 새로
    pdir.mkdir(parents=True, exist_ok=True)
    for f, k in [("분석.md", "summary"), ("기획추천.md", "plan"), ("맡기기결과.md", "plan")]:
        if (d / f).exists() and on(k):
            shutil.copy(d / f, pdir / f)
    if (d / "contact.jpg").exists() and on("thumb"):
        try:
            from PIL import Image
            im = Image.open(d / "contact.jpg"); im.thumbnail((640, 640)); im.convert("RGB").save(pdir / "썸네일.jpg", quality=80)
        except Exception:
            pass

    L = [f"# 🎬 {name}", ""]
    L.append("- 담은 것: " + " · ".join(PARTS[k] for k in PARTS if on(k)))
    L.append(f"- 상태: " + " · ".join(x for x, ok in [("받아쓰기", (d / "whisper.json").exists()), ("분석", bool(ana)), ("인터뷰", bool(iv)), ("편집안", bool(plan)), ("완성본", bool(outs))] if ok))
    if meta.get("mode"):
        L.append(f"- 방식: {'아바타' if meta['mode'] == 'avatar' else '직접 촬영'}")
    if outs:
        L.append(f"- 완성본: " + ", ".join(outs))
    if (pdir / "썸네일.jpg").exists():
        L += ["", "![장면 모아보기](썸네일.jpg)"]
    one = section(ana, "한 줄 요약") if on("summary") else ""
    if one:
        L += ["", "## 한 줄 요약", one]
    if iv and on("interview"):
        L += ["", "## 🎤 기획 인터뷰"]
        lab = {"value": "전할 가치", "appeal": "소구 포인트", "target": "누구에게", "mood": "분위기", "cta": "CTA", "refs": "레퍼런스·피할 것", "own": "직접 가진 자료"}
        for k, n in lab.items():
            v = iv.get(k)
            if v:
                L.append(f"- **{n}**: " + (" / ".join(v) if isinstance(v, list) else str(v)))
    if not on("design"):
        th = {}
    if not on("motion"):
        beats = []
    if not on("materials"):
        mats, mplan = [], []
    if not on("refs"):
        recs = []
    hooks = [b for b in beats if b.get("type") in ("hook", "title")]
    if hooks:
        L += ["", "## 훅·큰 제목"] + [f"- {b['s']:.1f}초 · {esc(b.get('text', ''))}" + (f" ({b.get('sub')})" if b.get("sub") else "") for b in hooks]
    if th:
        L += ["", "## 🎨 쓴 디자인", "| 항목 | 값 |", "|---|---|"]
        for k in THEME_KEYS:
            if th.get(k) not in (None, ""):
                v = th[k]
                link = f"[{v}](../../디자인/글꼴.md)" if k in ("capFont", "punchFont") else esc(v)
                L.append(f"| {k} | {link} |")
    if beats:
        L += ["", "## ✨ 쓴 모션", "| 시각 | 모션 | 내용 |", "|---|---|---|"]
        for b in beats:
            txt = b.get("text") or b.get("title") or b.get("file") or (f"{b.get('left','')} vs {b.get('right','')}" if b.get("type") == "versus" else "") or b.get("label", "")
            L.append(f"| {b.get('s', 0):.1f}초 | {BEAT_NAME.get(b.get('type'), b.get('type'))} | {esc(txt)[:60]} |")
    if mats or mplan:
        L += ["", "## 📎 자료"]
        for m in mats:
            L.append(f"- {m.get('file')} · {m.get('kind', '')}" + (f" · 출처 {m['credit']}" if m.get("credit") else "") + (f" · {m['src']}" if m.get("src") else "") + (f" · {m['note']}" if m.get("note") else ""))
        for r in mplan:
            L.append(f"- (계획) {esc(r.get('at', ''))} → {esc(r.get('need', ''))} · {r.get('how', '')} · {r.get('source', '')} · {r.get('status', '')}" + (f" · {r['url']}" if r.get("url") else ""))
    if recs:
        L += ["", "## 추천받은 레퍼런스"] + [f"- {r.get('kind')} {r.get('code') or r.get('key') or r.get('id', '')} — {r.get('learn', '')}: {r.get('why', '')}" for r in recs]
    mine = [l for l in fb if f"영상/{name}/" in l] if on("feedback") else []
    if mine:
        L += ["", "## 💬 이 영상 피드백"] + mine
    docs = [f for f in ["분석.md", "기획추천.md", "맡기기결과.md"] if (pdir / f).exists()]
    if docs:
        L += ["", "## 원문"] + [f"- [{f}]({f})" for f in docs]
    write(pdir / "README.md", "\n".join(L) + "\n")
    return {"name": name, "theme": th, "beats": beats, "mats": mats, "mplan": mplan, "recs": recs, "iv": iv, "one": one, "outs": outs}


def build():
    WIKI.mkdir(parents=True, exist_ok=True)
    fb = feedback_lines()
    write(WIKI / "메모" / "README.md", "# 메모\n\n자유롭게 적는 곳이에요. 이 폴더는 자동으로 덮어쓰지 않아요.\n", owned=True)
    # 마무리에서 사용자가 고른 영상·항목만 (자동으로 아무거나 넣지 않음)
    saved = rd_json(SAVED, {}) or {}
    infos = [project_page(n, ROOT / n, fb, set(v.get("parts", []))) for n, v in sorted(saved.items()) if (ROOT / n).exists()]
    vdir = WIKI / "영상"
    if vdir.exists():
        for old in vdir.iterdir():
            if old.is_dir() and old.name not in saved:
                shutil.rmtree(old)

    # 디자인: 글꼴 · 자막 스타일 · 모션
    fonts = {}
    for i in infos:
        for k in ("capFont", "punchFont"):
            f = i["theme"].get(k)
            if f:
                fonts.setdefault(f, []).append((i["name"], "자막" if k == "capFont" else "제목"))
    L = ["# 🔤 글꼴", "", "어느 영상에서 어떤 글꼴을 썼는지. 원본 파일: `숏폼스튜디오/글꼴/` (Pretendard·SUIT·Wanted Sans) · 나머지는 구글 글꼴.", "", "| 글꼴 | 쓴 곳 |", "|---|---|"]
    L += [f"| {f} | " + ", ".join(f"[{n}](../영상/{n}/README.md) ({w})" for n, w in v) + " |" for f, v in sorted(fonts.items())]
    write(WIKI / "디자인" / "글꼴.md", "\n".join(L) + "\n")
    L = ["# 💬 자막 스타일", "", "| 영상 | 느낌 | 하이라이트 | 글꼴 | 제목 효과 | 강조색 |", "|---|---|---|---|---|---|"]
    L += [f"| [{i['name']}](../영상/{i['name']}/README.md) | {i['theme'].get('capLook', 'classic')} | {i['theme'].get('capStyle', 'box')} | {i['theme'].get('capFont', '')} / {i['theme'].get('punchFont', '')} | {i['theme'].get('titleFx', '')} | {i['theme'].get('accent', '')} |" for i in infos if i["theme"]]
    write(WIKI / "디자인" / "자막스타일.md", "\n".join(L) + "\n")
    mo = {}
    for i in infos:
        for b in i["beats"]:
            mo.setdefault(b.get("type"), []).append((i["name"], b))
    L = ["# ✨ 모션", "", "모션 종류별로 어느 영상에서 어떻게 썼는지."]
    for t, lst in sorted(mo.items(), key=lambda x: -len(x[1])):
        L += ["", f"## {BEAT_NAME.get(t, t)} ({len(lst)}번)"]
        L += [f"- [{n}](../영상/{n}/README.md) {b.get('s', 0):.1f}초 — {esc(b.get('text') or b.get('title') or b.get('file') or '')[:50]}" for n, b in lst[:20]]
    write(WIKI / "디자인" / "모션.md", "\n".join(L) + "\n")
    # 예전 편집 스타일(레시피): 앱에서는 없앴고, 만들어 둔 것만 기록으로 보관
    rec = rd_json(Path(__file__).resolve().parent / "library" / "recipes.json", {}) or {}
    L = ["# 🎛 편집 스타일 (보관용)", "", "앱 보관함에서는 없앤 예전 '편집 스타일 통째로' 묶음이에요. 필요하면 채팅으로 \"이 느낌으로\" 부탁하세요.", ""]
    for k, r in rec.items():
        L += [f"## {r.get('name', k)} (`{k}`)", r.get("desc", "")] + [f"- [{x.get('t', '')}]({x.get('u', '')})" for x in (r.get("ref") or []) if isinstance(x, dict)] + [""]
    write(WIKI / "디자인" / "편집스타일.md", "\n".join(L) + "\n")

    # 자료
    L = ["# 📎 자료", "", "찾고 쓴 자료와 출처. 원칙: 내 자료 → 공식·공공기관·언론·공식 통계 → 직접 만든 표 (위키·블로그·커뮤니티 X).", ""]
    for i in infos:
        if i["mats"] or i["mplan"]:
            L.append(f"## [{i['name']}](../영상/{i['name']}/README.md)")
            L += [f"- {m.get('file')} · {m.get('kind', '')} · {m.get('credit', '') or m.get('note', '')} {m.get('src', '')}" for m in i["mats"]]
            L += [f"- (계획) {esc(r.get('need', ''))} · {r.get('how', '')} · {r.get('source', '')} {r.get('url', '')}" for r in i["mplan"]]
            L.append("")
    write(WIKI / "자료" / "자료.md", "\n".join(L) + "\n")

    # 레퍼런스
    tr = rd_json(LIB / "trends.json", {}) or {}
    L = [f"# 🔥 요즘 터지는 릴스 (조사 {tr.get('updated', '?')})", ""]
    for x in tr.get("items", []):
        L += [f"## {x.get('title', '')}", f"- @{x.get('account', '')} · 조회 {x.get('views', '')} · 좋아요 {x.get('likes', '')} · 평소 대비 {x.get('multiple', '')}배 · {x.get('type', '')}",
              f"- https://www.instagram.com/reel/{x.get('code', '')}/", f"- 왜 터졌나: {x.get('why', '')}", ""]
    write(WIKI / "레퍼런스" / "요즘릴스.md", "\n".join(L) + "\n")
    refs = rd_json(LIB / "refs.json", []) or []
    L = ["# ⭐ 내 레퍼런스", ""] + ([f"- **{r.get('title', '')}** ({r.get('kind', '')}) {r.get('url', '')} — {r.get('memo', '')}" for r in refs] or ["(아직 없어요 — 보관함에서 레퍼런스를 추가하면 여기 모여요)"])
    write(WIKI / "레퍼런스" / "내레퍼런스.md", "\n".join(L) + "\n")
    L = ["# ✅ 영상별로 추천받은 레퍼런스", ""]
    for i in infos:
        if i["recs"]:
            L.append(f"## [{i['name']}](../영상/{i['name']}/README.md)")
            L += [f"- {r.get('kind')} {r.get('code') or r.get('key') or r.get('id', '')} — {r.get('learn', '')}" for r in i["recs"]] + [""]
    write(WIKI / "레퍼런스" / "추천받은것.md", "\n".join(L) + "\n")

    # 첫 화면
    L = ["# 📖 나만의 숏폼 위키", "",
         "영상을 마무리할 때 내가 고른 것만 담기는 지식 창고예요. 앱 채팅에 **\"전에 썼던 ○○ 위키에서 찾아와\"** 라고 하면 여기서 찾아 써요.", "",
         f"- 영상 {len(infos)}개 · 피드백 {len(fb)}개 (언제 바뀌었는지는 GitHub 기록에서 볼 수 있어요)", "",
         "## 영상 (마무리에서 고른 것만)"] + ([f"- [{i['name']}](영상/{i['name']}/README.md)" + (f" — {i['one'][:60]}" if i["one"] else "") for i in infos] or ["- (아직 없어요 — 앱 5단계 마무리에서 \"위키에 정리\"를 고르면 들어가요)"]) + [
         "", "## 모아 보기", "- [🔤 글꼴](디자인/글꼴.md) · [💬 자막 스타일](디자인/자막스타일.md) · [✨ 모션](디자인/모션.md) · [🎛 편집 스타일(보관용)](디자인/편집스타일.md)",
         "- [📎 자료](자료/자료.md)", "- [🔥 요즘 릴스](레퍼런스/요즘릴스.md) · [⭐ 내 레퍼런스](레퍼런스/내레퍼런스.md) · [✅ 추천받은 것](레퍼런스/추천받은것.md)",
         "- [📏 편집 규칙 (항상 적용)](규칙/편집규칙.md) · [💬 피드백](피드백/피드백.md) · [📝 메모](메모/README.md)"]
    write(WIKI / "README.md", "\n".join(L) + "\n")

    # 검색용 목록
    idx = []
    for p in sorted(WIKI.rglob("*.md")):
        if ".git" in p.parts:
            continue
        t = rd(p)
        m = re.search(r"^#\s+(.+)$", t, re.M)
        idx.append({"path": p.relative_to(WIKI).as_posix(), "title": (m.group(1) if m else p.stem).strip(), "text": re.sub(r"\s+", " ", t)[:1500]})
    write(WIKI / "wiki.json", json.dumps(idx, ensure_ascii=False, indent=1))
    write(WIKI / ".gitignore", "*.mp4\n*.mov\n*.webm\n*.wav\n*.mp3\n*.woff2\n")
    make_skill(fb)
    return len(infos), len(fb)


def make_skill(fb):
    """피드백 → 스킬. 기획·편집할 때 Claude 가 불러와 반영하도록."""
    SKILL_DIR.mkdir(parents=True, exist_ok=True)
    body = "\n".join(fb) if fb else "- (아직 피드백이 없어요)"
    text = f"""---
name: my-shortform-feedback
description: 사용자가 숏폼(릴스·쇼츠)을 기획·편집·디자인하면서 남긴 피드백 모음 — 좋아한 것·싫어한 것·다음엔 이렇게. 숏폼 기획, 편집안 수정, 자막·글꼴·모션·색·효과음 고르기, 레퍼런스·자료 고르기, 훅·대본 쓰기를 할 때마다 먼저 읽고 그대로 반영한다. "전에 별로라고 했던 거", "내 취향대로", "피드백 반영해서"라고 할 때도 쓴다.
---

# 내 숏폼 피드백 (자동 생성 · {NOW})

숏폼 스튜디오 위키의 `피드백/피드백.md` 에서 만들어져요. 직접 고치지 말고 위키 파일이나 앱 채팅("이건 별로야")으로 남기세요.

## 지키는 법
- 아래 피드백과 어긋나는 제안은 하지 않는다. 어쩔 수 없으면 왜 그런지 한 줄로 말한다.
- 같은 주제에 피드백이 여러 개면 **가장 최근 것**을 따른다.
- 새 피드백을 들으면 `python talk/wiki_sync.py --feedback "내용" --project 이름 --tag 디자인|자막|모션|기획|자료|음악` 으로 저장한다.
- 더 자세한 기록(쓴 글꼴·모션·자료·인터뷰)은 위키: `{WIKI.as_posix()}` (README.md · wiki.json).

## 피드백
{body}
"""
    (SKILL_DIR / "SKILL.md").write_text(text, encoding="utf-8")


def git(*a, check=True):
    return subprocess.run(["git", "-C", str(WIKI), *a], capture_output=True, text=True, encoding="utf-8", check=check)


def commit_push(push=True):
    if not (WIKI / ".git").exists():
        git("init", "-b", "main")
    if not git("config", "user.name", check=False).stdout.strip():
        git("config", "user.name", "shortform-studio")       # 이 PC 의 git 이름이 없을 때만 (위키 저장소 안에서만 씀)
        git("config", "user.email", "shortform-studio@localhost")
    git("add", "-A")
    if git("diff", "--cached", "--quiet", check=False).returncode == 0:
        print("바뀐 것 없음")
    else:
        git("commit", "-q", "-m", f"위키 자동 정리 {NOW}")
        print("커밋했어요")
    if push and git("remote", check=False).stdout.strip():
        r = git("push", "-q", "-u", "origin", "main", check=False)
        print("GitHub에 올렸어요" if r.returncode == 0 else "올리기 실패: " + r.stderr.strip()[-200:])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-push", action="store_true")
    ap.add_argument("--feedback")
    ap.add_argument("--project", default="")
    ap.add_argument("--tag", default="")
    ap.add_argument("--save-project", help="마무리에서 위키에 담을 프로젝트")
    ap.add_argument("--parts", default="all", help="all 또는 summary,interview,plan,design,motion,materials,refs,feedback,thumb")
    ap.add_argument("--remove-project", help="위키에서 뺄 프로젝트")
    a = ap.parse_args()
    if a.save_project or a.remove_project:
        saved = rd_json(SAVED, {}) or {}
        if a.save_project:
            parts = list(PARTS) if a.parts == "all" else [x for x in a.parts.split(",") if x in PARTS]
            if not parts:
                sys.exit("담을 항목을 하나 이상 골라 주세요")
            saved[a.save_project] = {"parts": parts, "saved": time.strftime("%Y-%m-%d")}
            print(f"위키에 담기: {a.save_project} — " + ", ".join(PARTS[k] for k in parts))
        if a.remove_project:
            saved.pop(a.remove_project, None)
            print(f"위키에서 뺐어요: {a.remove_project}")
        write(SAVED, json.dumps(saved, ensure_ascii=False, indent=1))
    if a.feedback:
        add_feedback(a.feedback, a.project, a.tag)
    n, f = build()
    print(f"위키 정리: 영상 {n}개 · 피드백 {f}개 → {WIKI}")
    commit_push(not a.no_push)


if __name__ == "__main__":
    main()
