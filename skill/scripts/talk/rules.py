"""내 편집 규칙 (항상 적용) — 피드백으로 정한 고정 규칙을 코드로.

    python talk/rules.py            # 규칙 파일이 없으면 만들고, 위키 문서·스킬을 다시 씀
    python talk/rules.py --off hook2s   /  --on hook2s   # 규칙 하나 끄기·켜기 (사용자가 말할 때만)

규칙 파일: <숏폼스튜디오>/위키/규칙/편집규칙.json  (위키와 함께 비공개 GitHub 에 저장)
사람이 읽는 문서: 위키/규칙/편집규칙.md · 스킬: ~/.claude/skills/my-shortform-rules/SKILL.md
build_talk.py 가 code 규칙(머뭇거림·줌·자막 디자인·크롭 변화)을 직접 지키고,
앱의 AI 초안·추천·다 맡기기·점검이 ai/check 규칙을 따른다.
"""
import argparse, json, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import studio_paths as SP

RULES_FILE = SP.STUDIO / "위키" / "규칙" / "편집규칙.json"
SKILL_DIR = Path.home() / ".claude" / "skills" / "my-shortform-rules"

DEFAULT = {
    "stack": "Whisper 전사 → LLM 핵심 구간·카피 생성 → Claude Code 스킬/영상 OS → FFmpeg·Remotion 또는 편집기 자동화 → 사람 검수",
    "rules": [
        {"id": "hook2s", "on": True, "text": "첫 2초에 결론형 훅 배치", "how": "AI 초안이 영상의 결론·역발상 한 줄을 0~2초에 둠 · 점검이 2초 기준으로 검사", "params": {"hookMax": 2.0}},
        {"id": "core", "on": True, "text": "핵심 문장과 원본 타임코드 자동 선택", "how": "AI 초안이 받아쓰기에서 핵심 문장만 골라 원본 시각으로 컷을 짬 (빌드가 실제 소리에 맞춤)"},
        {"id": "clean", "on": True, "text": "반복·머뭇거림·긴 침묵 제거 (자연스러운 숨은 남김)", "how": "0.7초 넘는 침묵만 줄이고 짧은 숨은 남김 · 0.8초보다 짧은 조각은 만들지 않음 · 앞뒤가 쉼으로 떨어진 '음·어·그'와 반복만 잘라 냄",
         "params": {"gap": 0.7, "minPiece": 0.8, "fillers": ["음", "어", "아", "으", "에", "그", "저", "뭐", "막", "이제", "약간", "그니까"]}},
        {"id": "zoom", "on": True, "text": "얼굴과 소품을 110~125% 확대", "how": "빌드가 컷마다 1.10 ↔ 1.25 배로 번갈아 확대", "params": {"zoomPair": [1.10, 1.25]}},
        {"id": "brand", "on": True, "text": "형광 노랑·검정 브랜드 자막", "how": "기본 자막 디자인: Pretendard · 흰 글씨 + 형광 노랑·검정",
         "params": {"theme": {"accent": "#EEFF41", "ink": "#000000", "capColor": "#FFFFFF", "capLook": "clean", "capFont": "Pretendard", "punchFont": "Pretendard", "capWeight": 800}}},
        {"id": "emblock", "on": True, "text": "강조 단어만 색상 블록 적용", "how": "강조 단어만 형광 노랑 블록 + 검정 글씨, 나머지는 흰 글씨", "params": {"theme": {"capStyle": "emblock"}}},
        {"id": "change3s", "on": True, "text": "문장이 바뀔 때 자막·크롭 변화 (초는 정하지 않음)", "how": "자막은 한 화면 11자 안팎으로 짧게 · 화면 확대는 실제 컷이나 말이 쉬는 곳·문장이 끝나는 곳에서만 바뀜", "params": {"maxch": 11, "minChunk": 2.0}},
        {"id": "cta", "on": True, "text": "마지막 댓글 CTA 생성", "how": "원본 발화가 아니라 플랫폼용 새 카피로 마지막에 댓글 유도 (예: 댓글에 '○○' 남기면 …) · 점검이 검사"},
        {"id": "compress", "on": True, "text": "긴 구어체는 자막에서 논리 흐름으로 압축", "how": "말은 원본 그대로 두고 자막·큰 글자는 핵심 논리로 줄여 씀 (예: 성취 경험 → 요행이 없음을 앎 → AI 딸깍에 속지 않음 → 될 때까지 실행)"},
    ],
}


def load():
    if not RULES_FILE.exists():
        RULES_FILE.parent.mkdir(parents=True, exist_ok=True)
        RULES_FILE.write_text(json.dumps(DEFAULT, ensure_ascii=False, indent=1), encoding="utf-8")
    try:
        return json.loads(RULES_FILE.read_text(encoding="utf-8"))
    except Exception:
        return DEFAULT


def active(data=None):
    data = data or load()
    return {r["id"]: r for r in data.get("rules", []) if r.get("on")}


def write_docs(data=None):
    data = data or load()
    on = [r for r in data["rules"] if r.get("on")]
    off = [r for r in data["rules"] if not r.get("on")]
    md = ["# 📏 내 편집 규칙 (항상 적용)", "", "피드백으로 정한 고정 규칙이에요. 모든 영상에 자동으로 적용되고, 끄고 싶을 때만 말하면 돼요.", "",
          f"제작 스택: {data.get('stack', '')}", "", "| 규칙 | 어떻게 지키나 |", "|---|---|"]
    md += [f"| ✅ {r['text']} | {r.get('how', '')} |" for r in on]
    if off:
        md += ["", "## 꺼 둔 규칙"] + [f"- ⏸ {r['text']}" for r in off]
    (RULES_FILE.parent / "편집규칙.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    SKILL_DIR.mkdir(parents=True, exist_ok=True)
    body = "\n".join(f"- **{r['text']}** — {r.get('how', '')}" for r in on) or "- (켜진 규칙 없음)"
    (SKILL_DIR / "SKILL.md").write_text(f"""---
name: my-shortform-rules
description: 사용자의 숏폼 고정 편집 규칙 (항상 적용) — 첫 2초 결론형 훅, 핵심 문장 선택, 반복·머뭇거림·침묵 제거, 110~125% 확대, 형광 노랑·검정 브랜드 자막, 강조어만 색 블록, 1~3초마다 자막·크롭 변화, 마지막 댓글 CTA. 숏폼 기획·대본·편집안·자막·디자인·점검을 할 때마다 먼저 읽고 반드시 지킨다. 사용자가 "규칙 꺼 줘/켜 줘"라고 할 때만 바꾼다.
---

# 내 숏폼 편집 규칙 (자동 생성 · {time.strftime('%Y-%m-%d %H:%M')})

원본: `{RULES_FILE.as_posix()}` (위키 · 비공개 GitHub). 직접 고치지 말고 `python talk/rules.py --off <id>` / `--on <id>` 로 (사용자가 말할 때만).
제작 스택: {data.get('stack', '')}

## 항상 지키는 규칙
{body}

## 지키는 법
- 숏폼 스튜디오 빌드(build_talk.py)가 머뭇거림·침묵 제거, 확대, 자막 디자인, 크롭 변화를 코드로 지킨다. 프로젝트 themeOverride 가 있으면 그게 우선.
- AI 초안·추천·다 맡기기는 훅·핵심 문장·CTA·자막 압축 규칙을 지킨다. 어길 수밖에 없으면 왜 그런지 한 줄로 말한다.
- 규칙과 피드백(my-shortform-feedback)이 부딪히면 더 최근 것을 따르고, 사용자에게 알려 준다.
""", encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--off")
    ap.add_argument("--on")
    a = ap.parse_args()
    data = load()
    for rid, val in [(a.off, False), (a.on, True)]:
        if rid:
            hit = [r for r in data["rules"] if r["id"] == rid]
            if not hit:
                sys.exit(f"없는 규칙이에요: {rid}")
            hit[0]["on"] = val
            print(("켰어요: " if val else "껐어요: ") + hit[0]["text"])
    RULES_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    write_docs(data)
    print(f"규칙 {sum(1 for r in data['rules'] if r.get('on'))}개 켜짐 → {RULES_FILE}")


if __name__ == "__main__":
    main()
