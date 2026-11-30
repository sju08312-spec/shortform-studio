"""목표 길이 맞추기 — 완성 길이가 목표(예: 75초)를 넘으면 덜 중요한 컷부터 빼서 맞춘다.
    python talk/fit_length.py <프로젝트폴더> --target 75
    python talk/fit_length.py <프로젝트폴더> --target 75 --dry     # 무엇을 뺄지 보기만

빼는 순서(역할): - → 배경 → 전환 → 증거 → 질문 → 문제 → 반전 → 핵심. 훅·마무리·메시지는 절대 안 뺌.
같은 역할 안에서는 "넘친 만큼에 가장 가까운" 컷부터 (너무 많이 줄지 않게).
뺀 컷에 붙어 있던 모션(말한 단어·초로 위치를 정한 것)도 같이 뺀다.
바꾸기 전 plan.json 은 plan.json.bak 로 저장 — 앱의 "적용 취소"로 되돌릴 수 있다.
결과 기록: plan.json 의 "fitLength" = {target, before, after, removed:[{from,to,role,text}]}
"""
import argparse, json, re, shutil, subprocess, sys
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

HERE = Path(__file__).resolve().parent
DROP_ORDER = ["-", "배경", "전환", "증거", "질문", "문제", "반전", "핵심"]
KEEP = {"훅", "마무리", "메시지"}


def build(d: Path):
    r = subprocess.run([sys.executable, "-X", "utf8", str(HERE / "build_talk.py"), str(d)], capture_output=True, text=True, encoding="utf-8", errors="ignore")
    if r.returncode != 0:
        return None, (r.stdout + r.stderr)
    return json.loads((d / "talk.json").read_text(encoding="utf-8")), r.stdout


def clip_out(c, segs):
    return sum(s["to"] - s["from"] for s in segs if s["from"] >= c["from"] - 0.05 and s["to"] <= c["to"] + 0.05)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("--target", type=float, default=75)
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args()
    d = Path(a.project).resolve()
    pf = d / "plan.json"
    orig = pf.read_text(encoding="utf-8")
    plan = json.loads(orig)
    talk, log = build(d)
    if talk is None:
        sys.exit("지금 편집안이 빌드되지 않아요 — 먼저 고쳐 주세요:\n" + log[-400:])
    before = talk["total"]
    print(f"지금 {before:.1f}초 · 목표 {a.target:.0f}초")
    if before <= a.target:
        print("✓ 이미 목표 안이에요. 바꾼 것 없음.")
        return
    if not a.dry:
        shutil.copy(pf, d / "plan.json.bak")
    removed = []
    for _ in range(len(plan["clips"])):
        total = talk["total"]
        excess = total - a.target
        if excess <= 0:
            break
        pick = None
        for role in DROP_ORDER:
            group = [(i, c, clip_out(c, talk["segs"])) for i, c in enumerate(plan["clips"]) if (c.get("role") or "-") == role]
            group = [g for g in group if g[2] > 0]
            if not group:
                continue
            enough = [g for g in group if g[2] >= excess]
            pick = min(enough, key=lambda g: g[2]) if enough else max(group, key=lambda g: g[2])
            break
        if not pick:
            print("⚠ 더 뺄 수 있는 컷이 없어요 (남은 건 훅·핵심·마무리 같은 꼭 필요한 컷). 여기서 멈춰요.")
            break
        i, c, dur = pick
        plan["clips"].pop(i)
        removed.append({"from": c["from"], "to": c["to"], "role": c.get("role") or "-", "text": (c.get("text") or "")[:60], "sec": round(dur, 2)})
        # 뺀 컷 안을 초로 가리키던 모션은 같이 뺌
        plan["beats"] = [b for b in plan.get("beats", []) if not (isinstance(b.get("at", b.get("src")), (int, float)) and c["from"] <= b.get("at", b.get("src")) <= c["to"])]
        for _try in range(10):   # 말한 단어로 위치를 정한 모션이 뺀 컷에만 있으면 빌드가 멈춤 → 그 모션도 뺌
            pf.write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
            talk, log = build(d)
            if talk is not None:
                break
            m = re.search(r"모션 위치를 못 찾았어요: '(.+?)'", log)
            if not m:
                pf.write_text(orig, encoding="utf-8"); sys.exit("빌드가 실패해서 원래대로 돌려놨어요:\n" + log[-400:])
            anchor = m.group(1)
            n0 = len(plan["beats"])
            plan["beats"] = [b for b in plan["beats"] if str(b.get("at", b.get("src"))) != anchor]
            if len(plan["beats"]) == n0:
                pf.write_text(orig, encoding="utf-8"); sys.exit("모션 위치 문제를 못 풀어서 원래대로 돌려놨어요: " + anchor)
            print(f"  · 뺀 컷에 있던 모션도 뺌: '{anchor}'")
        print(f"  − [{removed[-1]['role']}] {c['from']:.1f}~{c['to']:.1f}초 ({dur:.1f}초) {removed[-1]['text'][:30]}")
    after = talk["total"]
    plan["fitLength"] = {"target": a.target, "before": round(before, 1), "after": round(after, 1), "removed": removed}
    if a.dry:
        pf.write_text(orig, encoding="utf-8"); build(d)
        print(f"(보기만) 뺄 컷 {len(removed)}개 → {after:.1f}초")
        return
    pf.write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    build(d)
    print(f"✓ {before:.1f}초 → {after:.1f}초 (컷 {len(removed)}개 뺌). 되돌리려면 앱의 '적용 취소'.")


if __name__ == "__main__":
    main()
