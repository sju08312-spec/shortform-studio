"""3단계 렌더링 — 대본(script.md) → HeyGen 아바타 영상 (src.mp4)
API 키: 환경변수 HEYGEN_API_KEY 또는 숏폼스튜디오/캐릭터보관함/<이름>/avatar.json 의 "api_key_env" 가 가리키는 변수
⚠ 유료: 생성 1회마다 HeyGen 크레딧이 나가요. --yes 없으면 길이·예상만 보여 주고 멈춤.

사용:
  python avatar_render.py <프로젝트폴더> --avatar <캐릭터이름> [--yes] [--turbo]
  python avatar_render.py --list-looks          # 내 디지털 트윈 look ID 목록
"""
import argparse, json, os, sys, time, urllib.request
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

API = "https://api.heygen.com"
import sys as _s; from pathlib import Path as _P; _s.path.insert(0, str(_P(__file__).resolve().parent.parent))
import studio_paths as SP   # PC마다 다른 경로 (~/.shortform-studio.json)
CHAR = SP.CHARACTERS


def req(method, path, key, body=None):
    r = urllib.request.Request(API + path, method=method, headers={"x-api-key": key, "Content-Type": "application/json", "Accept": "application/json"},
                               data=json.dumps(body).encode() if body is not None else None)
    with urllib.request.urlopen(r, timeout=60) as f:
        j = json.loads(f.read().decode())
    return j.get("data", j) if isinstance(j, dict) else j


def spoken_text(script_md: str) -> str:
    from script_to_plan import parse_script
    return " ".join(l["say"] for l in parse_script(script_md)["lines"])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project", nargs="?")
    ap.add_argument("--avatar")
    ap.add_argument("--yes", action="store_true")
    ap.add_argument("--turbo", action="store_true")
    ap.add_argument("--list-looks", action="store_true")
    a = ap.parse_args()

    cfg = json.loads((CHAR / a.avatar / "avatar.json").read_text(encoding="utf-8")) if a.avatar else {}
    key = os.environ.get(cfg.get("api_key_env", "HEYGEN_API_KEY"))
    if not key:
        sys.exit("HeyGen API 키가 없어요. 환경변수 HEYGEN_API_KEY 를 설정하거나, HeyGen 웹에서 직접 만든 영상을 프로젝트 폴더에 src.mp4 로 넣으세요.")

    if a.list_looks:
        print(json.dumps(req("GET", "/v3/avatars/looks?avatar_type=digital_twin&ownership=private", key), ensure_ascii=False, indent=1)[:4000])
        return

    d = Path(a.project).resolve()
    text = spoken_text((d / "script.md").read_text(encoding="utf-8"))
    est = len(text.replace(" ", "")) / 6.5   # 한국어 대략 초당 6~7자
    print(f"대본 {len(text)}자 · 예상 길이 약 {est:.0f}초 · 아바타 {cfg.get('avatar_id')} · 목소리 {cfg.get('voice_id')}")
    if not a.yes:
        print("※ 유료 생성이라 여기서 멈춤. 확인했으면 --yes 를 붙여 다시 실행하세요.")
        return
    body = {"type": "avatar", "avatar_id": cfg["avatar_id"], "voice_id": cfg["voice_id"], "script": text,
            "title": d.name, "resolution": "1080p", "aspect_ratio": "9:16",
            "engine": {"type": "heygen-avatar-6-turbo" if a.turbo else cfg.get("engine", "heygen-avatar-6")}}
    if cfg.get("motion_prompt"):
        body["motion_prompt"] = cfg["motion_prompt"]
    job = req("POST", "/v3/videos", key, body)
    vid = job.get("video_id") or job.get("id")
    print("생성 요청:", vid)
    (d / "avatar_job.json").write_text(json.dumps(job, ensure_ascii=False), encoding="utf-8")
    while True:
        time.sleep(15)
        st = req("GET", f"/v3/videos/{vid}", key)
        print("  상태:", st.get("status"))
        if st.get("status") == "completed":
            urllib.request.urlretrieve(st["video_url"], d / "avatar_raw.mp4")
            break
        if st.get("status") == "failed":
            sys.exit(f"실패: {st.get('failure_code')} {st.get('failure_message')}")
    print("받음:", d / "avatar_raw.mp4", "→ 다음: python prep_talk.py", d / "avatar_raw.mp4", "<이름>")


if __name__ == "__main__":
    main()
