"""웹페이지를 캡처해서 프로젝트의 자료/ 폴더에 넣는다 (PC 의 크롬을 화면 없이 실행, 무료).

    python talk/capture_web.py <프로젝트폴더> <주소> [--name 이름] [--view phone|desktop] [--long]

  --view phone   (기본) 휴대폰 화면 크기 → 폰 틀(frame: "phone")에 넣기 좋음
  --view desktop 컴퓨터 화면 크기 → 브라우저 틀(frame: "browser")에 넣기 좋음
  --long         페이지를 길게 찍음 → 스크롤 자료(scroll: true)용

결과: 자료/<이름>.png  +  자료/목록.json 에 한 줄 추가 (출처 주소·도메인 = credit)
로그인이 필요한 페이지·인스타·유튜브는 못 찍어요 → 사용자에게 스크린샷이나 화면 녹화를 부탁.
"""
import argparse, json, os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.parse import urlparse

PHONE_UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 "
            "(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")


def find_chrome() -> str:
    cfg = Path.home() / ".shortform-studio.json"
    try:
        c = json.loads(cfg.read_text(encoding="utf-8")).get("chrome")
        if c and Path(c).exists():
            return c
    except Exception:
        pass
    for c in [r"C:\Program Files\Google\Chrome\Application\chrome.exe",
              r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
              r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
              "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]:
        if Path(c).exists():
            return c
    for n in ["google-chrome", "chromium", "chrome", "msedge"]:
        if shutil.which(n):
            return shutil.which(n)
    sys.exit("크롬(또는 엣지)을 찾지 못했어요. ~/.shortform-studio.json 의 \"chrome\" 에 경로를 적어 주세요.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("proj")
    ap.add_argument("url")
    ap.add_argument("--name")
    ap.add_argument("--view", choices=["phone", "desktop"], default="phone")
    ap.add_argument("--long", action="store_true")
    ap.add_argument("--wait", type=int, default=6000, help="페이지가 뜰 때까지 기다리는 시간(ms)")
    a = ap.parse_args()

    proj = Path(a.proj)
    if not proj.exists():
        sys.exit(f"프로젝트 폴더가 없어요: {proj}")
    if not re.match(r"^https?://", a.url):
        sys.exit("주소는 http:// 또는 https:// 로 시작해야 해요")
    dom = urlparse(a.url).netloc.replace("www.", "")
    if re.search(r"(instagram|youtube|youtu\.be|tiktok|facebook)\.", dom):
        sys.exit(f"{dom} 은(는) 로그인·차단 때문에 캡처가 안 돼요. 화면 녹화나 스크린샷을 자료로 올려 주세요.")
    out_dir = proj / "자료"
    out_dir.mkdir(exist_ok=True)
    name = re.sub(r'[\\/:*?"<>|\s]+', "_", a.name or (dom + "_" + time.strftime("%H%M%S"))).strip("_")
    out = out_dir / f"{name}.png"

    if a.view == "phone":
        w, h, dpr, mob, ua = 430, 932, 2.5, "1", PHONE_UA
    else:
        w, h, dpr, mob, ua = 1280, 800, 1.5, "0", ""
    # 정확한 화면 크기로 찍으려고 크롬 개발자 도구 연결로 찍음 (capture_web.mjs, Node 22+)
    eng = Path(__file__).with_name("capture_web.mjs")
    cmd = ["node", str(eng), find_chrome(), a.url, str(out), str(w), str(h), str(dpr), mob, "1" if a.long else "0", str(a.wait)] + ([ua] if ua else [])
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", timeout=120)
    except subprocess.TimeoutExpired:
        sys.exit("페이지가 너무 오래 걸려서 멈췄어요.")
    if r.returncode != 0 or not out.exists() or out.stat().st_size < 2000:
        sys.exit("캡처에 실패했어요. " + (r.stderr or "").strip()[-300:])

    lst = out_dir / "목록.json"
    try:
        items = json.loads(lst.read_text(encoding="utf-8"))
    except Exception:
        items = []
    items = [x for x in items if x.get("file") != f"자료/{out.name}"]
    items.append({"file": f"자료/{out.name}", "kind": "capture", "src": a.url, "credit": dom,
                  "view": a.view, "long": a.long, "at": time.strftime("%Y-%m-%d %H:%M")})
    lst.write_text(json.dumps(items, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({"file": f"자료/{out.name}", "credit": dom,
                      "tip": ("frame: phone" if a.view == "phone" else "frame: browser") + (", scroll: true" if a.long else "")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
