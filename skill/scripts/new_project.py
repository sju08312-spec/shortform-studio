"""새 영상 프로젝트 폴더 만들기
사용: python new_project.py <이름> [--type 숏드라마|리뷰|제품광고] [--brand <계정>]
결과: 숏폼스튜디오/프로젝트/2026-11-25_<이름>/ (edit.json, 기획안.md, img/ clips/ audio/ refs/ out/)
"""
import argparse, datetime, shutil
from common import PROJECTS, BRANDS, load, save

TYPES = {
    # 유형: (컷 수, 컷 길이(초), 포스터 길이, 기본 자막 프리셋, 기본 모션 순환, 설명)
    "숏드라마": (8, 2.4, 2.5, "drama", ["push", "zoomIn", "punch", "panR", "zoomOut", "shake", "zoomIn", "panL"],
               "인물 2명 이상 · 대사는 영상 AI가 인물 입으로 · 마지막 제품 포스터 + 나레이션 한 줄"),
    "리뷰": (6, 3.0, 2.5, "influencer", ["punch", "zoomIn", "panUp", "punch", "zoomOut", "push"],
            "문제 → 제품 등장 → 소구점 1·2·3 → 결말 포스터 · 나레이션 전체"),
    "제품광고": (5, 2.0, 2.5, "emotion", ["zoomIn", "panUp", "push", "zoomOut", "punch"],
              "푸드/제품 CF · 컷마다 동작 하나 · 마지막 포스터"),
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("name")
    ap.add_argument("--type", default="리뷰", choices=list(TYPES))
    ap.add_argument("--brand", default=None)
    a = ap.parse_args()

    d = PROJECTS / f"{datetime.date.today().isoformat()}_{a.name}"
    if d.exists():
        raise SystemExit(f"이미 있어요: {d}")
    for sub in ["img", "clips", "audio/sfx", "refs", "out"]:
        (d / sub).mkdir(parents=True, exist_ok=True)

    n, dur, pdur, preset, motions, desc = TYPES[a.type]
    cuts = [{"id": f"c{i+1:02d}", "src": f"img/c{i+1:02d}.png", "dur": dur, "motion": motions[i % len(motions)],
             "transition": "cut" if i == 0 else "white" if i == 1 else "cut", "subtitle": ""} for i in range(n)]
    cuts.append({"id": "poster", "src": "img/poster.png", "dur": pdur, "motion": "zoomOut", "transition": "fade", "subtitle": ""})

    edit = {
        "title": a.name, "type": a.type,
        "cuts": cuts,
        "subtitles": [],
        "style": {"preset": preset},
        "footer": "",
        "audio": {"narration": [], "sfx": [], "bgm": None},
    }

    brand = None
    if a.brand:
        bf = BRANDS / f"{a.brand}.json"
        if not bf.exists():
            raise SystemExit(f"브랜드 파일이 없어요: {bf}")
        brand = load(bf)
        edit["brand"] = a.brand
        edit["style"] = {**edit["style"], **brand.get("style", {})}
        if brand.get("label"):
            edit["label"] = brand["label"]
        if brand.get("footer"):
            edit["footer"] = brand["footer"]
        if brand.get("bgm") and (BRANDS / brand["bgm"]).exists():
            shutil.copy(BRANDS / brand["bgm"], d / "audio" / "bgm.mp3")
            edit["audio"]["bgm"] = {"src": "audio/bgm.mp3", "vol": 0.28}

    save(d / "edit.json", edit)
    (d / "기획안.md").write_text(
        f"# 기획안 — {a.name}\n\n"
        f"- 유형: {a.type} ({desc})\n- 계정: {a.brand or '-'}\n- 비율: 9:16 · 길이: 약 {round(n*dur+pdur)}초\n\n"
        "## 한 문장\n\n\n## 핵심 소구점\n\n\n## 등장인물 / 제품\n\n\n"
        "## 컷 표\n\n| 컷 | 시간 | 화면 [구도] | 동작 (하나만) | 대사·나레이션 | 자막 | 소리 |\n|---|---|---|---|---|---|---|\n"
        + "".join(f"| {c['id']} | {c['dur']}초 | | | | | |\n" for c in cuts)
        + "\n## 이미지 프롬프트\n\n", encoding="utf-8")
    print(d)


if __name__ == "__main__":
    main()
