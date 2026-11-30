"""컷 이미지 만들기 (API 방식) — 인물 시트·원본 사진·제품 사진을 매 컷 참조로 같이 넣어 얼굴/제품 고정
API 키가 있어야 해요 (없으면 SKILL.md 의 '웹 방식(ego + Gemini)'으로 만들어요).
  OpenAI : 환경변수 OPENAI_API_KEY   (모델: OPENAI_IMAGE_MODEL, 기본 gpt-image-1 — GPT Image 2 쓰려면 그 모델 이름으로)
  Gemini : 환경변수 GEMINI_API_KEY   (모델: GEMINI_IMAGE_MODEL, 기본 gemini-2.5-flash-image)

사용:
  python image_gen.py <프로젝트> --batch            # 프로젝트/prompts.json 전부
  python image_gen.py <프로젝트> --id c03 --prompt "..." --ref refs/준호_시트.png --ref refs/제품.png
  python image_gen.py <프로젝트> --batch --only c03,c05   # 일부 컷만 다시
prompts.json 형식: [{"id": "c01", "prompt": "...", "refs": ["refs/준호_시트.png", "refs/제품.png"]}, ...]
  refs 경로는 프로젝트 폴더 기준. "@캐릭터/준호/sheet.png" 처럼 쓰면 캐릭터보관함 기준.
결과: img/<id>.png (1080x1920으로 맞춤), 이전 파일은 img/_old/ 로 옮겨 둠
"""
import argparse, base64, json, os, shutil, sys, time
from pathlib import Path
import requests
from common import project_dir, load, CHARACTERS
from fit import fit_916


def ref_path(d: Path, r: str) -> Path:
    return CHARACTERS / r[len("@캐릭터/"):] if r.startswith("@캐릭터/") else d / r


def gen_openai(prompt, refs, key):
    model = os.environ.get("OPENAI_IMAGE_MODEL", "gpt-image-1")
    h = {"Authorization": f"Bearer {key}"}
    if refs:
        files = [("image[]", (p.name, open(p, "rb"), "image/png")) for p in refs]
        r = requests.post("https://api.openai.com/v1/images/edits", headers=h, files=files,
                          data={"model": model, "prompt": prompt, "size": "1024x1536", "quality": "high", "n": "1"}, timeout=600)
    else:
        r = requests.post("https://api.openai.com/v1/images/generations", headers=h,
                          json={"model": model, "prompt": prompt, "size": "1024x1536", "quality": "high", "n": 1}, timeout=600)
    if r.status_code != 200:
        raise RuntimeError(f"OpenAI {r.status_code}: {r.text[:400]}")
    return base64.b64decode(r.json()["data"][0]["b64_json"])


def gen_gemini(prompt, refs, key):
    model = os.environ.get("GEMINI_IMAGE_MODEL", "gemini-2.5-flash-image")
    parts = [{"text": prompt + "\nVertical 9:16 composition."}]
    for p in refs:
        mime = "image/jpeg" if p.suffix.lower() in (".jpg", ".jpeg") else "image/png"
        parts.append({"inline_data": {"mime_type": mime, "data": base64.b64encode(p.read_bytes()).decode()}})
    body = {"contents": [{"parts": parts}],
            "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": "9:16"}}}
    r = requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                      headers={"x-goog-api-key": key}, json=body, timeout=600)
    if r.status_code != 200:
        raise RuntimeError(f"Gemini {r.status_code}: {r.text[:400]}")
    for part in r.json()["candidates"][0]["content"]["parts"]:
        data = part.get("inline_data") or part.get("inlineData")
        if data:
            return base64.b64decode(data["data"])
    raise RuntimeError("Gemini 응답에 이미지가 없어요 (안전 필터에 걸렸을 수 있어요)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("--batch", action="store_true")
    ap.add_argument("--only", default="")
    ap.add_argument("--id")
    ap.add_argument("--prompt")
    ap.add_argument("--ref", action="append", default=[])
    ap.add_argument("--provider", choices=["openai", "gemini"], default=None)
    ap.add_argument("--no-fit", action="store_true", help="시트처럼 9:16으로 자르면 안 되는 이미지")
    a = ap.parse_args()

    d = project_dir(a.project)
    provider = a.provider or ("openai" if os.environ.get("OPENAI_API_KEY") else "gemini" if os.environ.get("GEMINI_API_KEY") else None)
    if not provider:
        sys.exit("API 키가 없어요. OPENAI_API_KEY 또는 GEMINI_API_KEY 를 설정하거나, 웹 방식(ego + Gemini)으로 만들어 주세요.")
    key = os.environ["OPENAI_API_KEY" if provider == "openai" else "GEMINI_API_KEY"]
    fn = gen_openai if provider == "openai" else gen_gemini

    jobs = load(d / "prompts.json") if a.batch else [{"id": a.id, "prompt": a.prompt, "refs": a.ref}]
    only = {x for x in a.only.split(",") if x}
    if only:
        jobs = [j for j in jobs if j["id"] in only]

    (d / "img" / "_old").mkdir(parents=True, exist_ok=True)
    for j in jobs:
        refs = [ref_path(d, r) for r in j.get("refs", [])]
        missing = [str(r) for r in refs if not r.exists()]
        if missing:
            print(f"[{j['id']}] 참조 이미지 없음: {missing}"); continue
        out = d / "img" / f"{j['id']}.png"
        if out.exists():
            shutil.move(out, d / "img" / "_old" / f"{j['id']}_{int(time.time())}.png")
        t0 = time.time()
        try:
            png = fn(j["prompt"], refs, key)
        except Exception as e:
            print(f"[{j['id']}] 실패: {e}"); continue
        out.write_bytes(png)
        if not (a.no_fit or j.get("noFit")):
            fit_916(out)
        print(f"[{j['id']}] {provider} 완료 {time.time()-t0:.0f}초 → {out}")


if __name__ == "__main__":
    main()
