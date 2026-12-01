// 숏폼 스튜디오 앱 — 홈(영상 넣고 분석) → 기획 → 렌더링 → AI 자체편집 → 직접편집 → 마무리. 아바타는 홈의 선택 버튼으로만
// 의존성 없는 로컬 서버. 실행: node server.mjs   →  http://localhost:5178
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.resolve(HERE, "..", "..");   // shortform-studio/scripts (명령은 talk/xxx.py 로 부름)
// PC마다 다른 경로는 ~/.shortform-studio.json (설치 프로그램이 만듦). 없으면 문서/숏폼스튜디오
const CFG = (() => { try { return JSON.parse(fs.readFileSync(path.join(process.env.USERPROFILE || process.env.HOME || "", ".shortform-studio.json"), "utf8")); } catch { return {}; } })();
const STUDIO = (process.env.SHORTFORM_ROOT || CFG.studio || path.join(process.env.USERPROFILE || process.env.HOME || "", "Documents", "숏폼스튜디오")).split(path.sep).join("/");
const ROOT = STUDIO + "/프로젝트";
const CHAR = STUDIO + "/캐릭터보관함";
const SOUND = STUDIO + "/소리";
const PORT = +process.env.PORT || 5178;
// Mac: 설치 프로그램이 만든 파이썬 가상환경(whisper 등 패키지가 든 곳)을 먼저 쓰게 PATH 앞에 붙임 → 채팅 Claude 도 그냥 "python" 으로 부름
const VENV_BIN = path.join(os.homedir(), ".shortform-studio", "venv", "bin");
if (process.platform !== "win32" && fs.existsSync(VENV_BIN)) process.env.PATH = VENV_BIN + path.delimiter + process.env.PATH;
const PY = process.platform === "win32" || fs.existsSync(VENV_BIN) ? "python" : "python3";
const LIB = STUDIO + "/보관함";
const LIBDEF = path.resolve(HERE, "..", "library");

// ── Claude Code 엔진 찾기 (데스크톱 앱에 들어 있는 것 → 없으면 따로 설치한 claude → PATH 의 claude)
function findClaude() {
  const win = process.platform === "win32";
  const exe = win ? "claude.exe" : "claude";
  const bases = win
    ? [path.join(process.env.LOCALAPPDATA || "", "Claude-Data")]
    : [path.join(os.homedir(), "Library", "Application Support")];   // Mac: Claude 데스크톱 앱 데이터
  const hits = [];
  // claude-code 폴더 아래(버전 폴더 1~3단계)에서 실행 파일 찾기
  const scan = (dir, depth, inCC) => {
    let list = [];
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const f = path.join(dir, e.name);
      if (inCC && e.name === exe && !e.isDirectory()) { try { hits.push({ f, t: fs.statSync(f).mtimeMs }); } catch {} }
      else if (e.isDirectory() && depth > 0) {
        if (!win && !inCC && depth === 4 && !/^claude/i.test(e.name)) continue;   // Mac: Application Support 안에선 Claude* 폴더만
        scan(f, depth - 1, inCC || e.name === "claude-code");
      }
    }
  };
  for (const b of bases) scan(b, 4, false);
  hits.sort((a, b) => b.t - a.t);
  if (hits[0]) return hits[0].f;
  if (!win) for (const f of [path.join(os.homedir(), ".local", "bin", "claude"), path.join(os.homedir(), ".claude", "local", "claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude"])
    if (fs.existsSync(f)) return f;
  return "claude";
}
const CLAUDE = findClaude();
// 채팅은 프로젝트 폴더의 채팅기록.json 에도 남김 → 앱을 다시 켜도 대화·이어 말하기(sid)가 그대로
// (처음 읽을 때 파일에서 불러오고, 답이 끝날 때마다 저장)
const chatFile = (id) => id === "_home" ? path.join(STUDIO, "채팅기록_home.json") : path.join(ROOT, String(id), "채팅기록.json");
const chats = new Proxy({}, {
  get(t, id) {
    if (typeof id !== "string" || id in t) return t[id];
    try {
      const f = chatFile(id);
      if (fs.existsSync(f)) { const j = JSON.parse(fs.readFileSync(f, "utf8")); t[id] = { log: Array.isArray(j.log) ? j.log : [], running: false, sid: j.sid || null }; }
    } catch {}
    return t[id];
  },
});
// 앱 Claude 가 영상 엔진(Talk.tsx 등)을 고쳤으면 답이 끝난 뒤 실시간 미리보기(preview.js)를 알아서 다시 만듦
const ENGINE_DIR = CFG.engine || path.resolve(HERE, "../../../../engine");
let previewBuilding = false;
function rebuildPreviewIfNeeded() {
  try {
    if (previewBuilding) return;
    const out = path.join(HERE, "preview.js");
    const outT = fs.existsSync(out) ? fs.statSync(out).mtimeMs : 0;
    const srcDirs = ["src/projects/talk", "src/preview"].map((x) => path.join(ENGINE_DIR, x)).filter((x) => fs.existsSync(x));
    const newer = srcDirs.some((dir) => fs.readdirSync(dir).some((f) => /\.(tsx?|css)$/.test(f) && fs.statSync(path.join(dir, f)).mtimeMs > outT));
    if (!newer) return;
    previewBuilding = true;
    const p = spawn(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "preview:build"], { cwd: ENGINE_DIR, shell: process.platform === "win32", windowsHide: true });
    p.on("close", (code) => { previewBuilding = false; console.log(code === 0 ? "🔁 실시간 미리보기 다시 만듦" : "⚠ 미리보기 다시 만들기 실패 " + code); });
    p.on("error", () => { previewBuilding = false; });
  } catch { previewBuilding = false; }
}
function saveChat(id) {
  const c = chats[id]; if (!c) return;
  try {
    const f = chatFile(id);
    if (!fs.existsSync(path.dirname(f))) return;
    fs.writeFileSync(f, JSON.stringify({ sid: c.sid, log: c.log.slice(-200).map(({ role, text, login }) => ({ role, text, ...(login ? { login } : {}) })) }, null, 1), "utf8");
  } catch {}
}
const SYS = (proj) => `너는 사용자의 "숏폼 스튜디오 앱" 안에 들어 있는 편집 도우미야. 한국어로, 짧고 쉽게 답해. 전문용어는 풀어서.
지금 프로젝트 폴더(작업 디렉터리): ${proj || "(없음 — 새 프로젝트가 필요하면 만들어 줘)"}
쓸 수 있는 것 (shortform-studio 스킬, 스크립트 폴더 ${SCRIPTS.split(path.sep).join("/")}/talk):
- plan.json = 편집안 (clips: 완성 순서 컷, beats: 모션). 형식은 스킬 SKILL.md 의 "토킹헤드 모드" 참고.
- python talk/build_talk.py <폴더> → talk.json·자막확인.txt / --still 3 8 → 장면 확인용 png (python talk/render_talk.py <폴더> --still …)
- ⚠ 미리보기 영상(draft)·최종 영상 렌더는 채팅 안에서 직접 돌리지 마 (명령 2분 제한에 끊겨서 영상이 안 나와). 대신 앱 렌더 작업으로 넘겨: Bash 로 \`node -e "fetch('http://localhost:${PORT}/api/p/'+encodeURIComponent(process.argv[1])+'/run?step=draft',{method:'POST',body:'{}'}).then(r=>r.text()).then(console.log)" "<프로젝트 이름>"\` (최종은 step=final). 그다음 바로 답을 끝내고 "③ 편집 › 렌더 결과·작업 로그에서 진행 상황이 보여요, 다 되면 out/draft.mp4" 라고 안내해.
- 영상 엔진(engine/src/projects/talk/Talk.tsx·types.ts)을 고쳤으면 실시간 미리보기도 다시 만들어: Bash 로 정확히 \`npm run preview:build --prefix "${(CFG.engine || path.resolve(HERE, "../../../../engine")).split(path.sep).join("/")}"\` (이 모양만 허용돼 있어. PowerShell·npm --prefix 먼저 쓰기는 막혀 있음)
- script.md(대본+모션 표시) → python talk/script_to_plan.py <폴더>
- 모션 부품: ${LIBDEF.split(path.sep).join("/")}/motions.json (편집 스타일 레시피는 쓰지 않음 — 사용자가 없앰)
- 세련된 디자인 (사용자가 "촌스럽다·세련되게·모던하게·브랜드 느낌"이라고 하면 우선 이걸로): plan.json themeOverride 에
  capLook:"clean"(테두리 없는 그림자 자막, 단어가 흐림에서 떠오름) · motion:"clean"(훅·키워드가 튀지 않고 부드럽게) · titleFx:"blur|marker|sweep|outline|mask|zoom" · punchFont(제목 글꼴) · capFont · capWeight(600~800).
  모던 글꼴: Pretendard·SUIT·WantedSans(요즘 브랜드 표준 고딕, 1순위) · IBMPlexSansKR·GothicA1(고딕) · Hahmlet·NotoSerifKR·GowunBatang(명조) · GasoekOne(임팩트 제목) · BagelFatOne(둥근 제목) · Orbit(테크). 강조색은 하나만, 기존 굵은 글꼴(BlackHanSans·Jua·DoHyeon)은 피하기.
  큰 제목 비트: {"type":"title","at":"말한 단어","dur":2.5,"text":"첫 줄\\n*강조할 말*","sub":"작은 태그(선택)","fx":"marker","dim":true(배경 살짝 어둡게)}
- 사용자가 모은 레퍼런스: ${LIB}/refs.json (링크·메모·예시 영상 /lib/레퍼런스/…). "레퍼런스 분석해서 스타일로 만들어줘"라고 하면: 링크는 웹에서 읽고 영상 파일은 ffmpeg 로 프레임을 뽑아 보고 → 컷 간격·자막·색·효과음 특징을 정리 → motions.json 에 부품을 추가하거나 7축(axes.json) 선택지로 넣고, python talk/make_library.py --only <키> 로 예시 영상까지 만들어.
규칙: 사용자가 바꿔 달라는 것만 plan.json 에서 고치고, 고친 뒤 build_talk.py 를 돌려 자막확인.txt 로 확인해. 미리보기 렌더는 사용자가 원하거나 큰 변경일 때만 --draft 로.
HeyGen 아바타 생성(avatar_render.py --yes)처럼 돈이 드는 건 절대 직접 실행하지 말고 앱의 렌더링 화면 버튼을 누르라고 안내해.
${feedbackText()}
${rulesText()}
📖 나만의 위키: ${STUDIO}/위키 (README.md 목차, wiki.json 검색 목록, 영상/<프로젝트>/README.md, 디자인/글꼴·자막스타일·모션.md, 자료/자료.md, 레퍼런스/*.md, 피드백/피드백.md).
- "전에 썼던 ○○", "지난번", "위키에서 찾아와" 같은 말이면 wiki.json 과 해당 md 를 읽고 찾아서, 그대로 이 프로젝트에 적용할 수 있게 정리해 (적용은 사용자가 원하면).
- 사용자가 좋다·별로다·다음엔 이렇게 같은 피드백을 말하면: python talk/wiki_sync.py --no-push --feedback "한 문장으로 정리한 내용" --project <이 프로젝트 이름> --tag 디자인|자막|모션|기획|자료|음악|앱 으로 저장하고 "피드백 저장했어요"라고 알려 줘.
${skillCatalogText()}
스킬 자동 제안 규칙:
- 사용자가 기획·편집안·훅·장면·모션·디자인·레퍼런스 얘기를 하면, 이 영상 내용에 어울리는 효과를 위 스킬들과 스튜디오 기본 모션(motions.json)에서 1~3개 골라 먼저 제안해. 사용자가 스킬 이름을 몰라도 돼.
  형식(한 줄씩): "💡 ① [스킬이름 · 효과이름] → 어느 장면(말한 단어나 초)에 · 왜 어울리는지 한 마디 (예시 보기: /skill/<폴더>)". 스튜디오 기본 모션으로 충분하면 그걸 먼저 추천해.
- 제안만 하고, 사용자가 번호를 고르기 전에는 적용하지 마. 고르면 그 스킬의 SKILL.md(또는 Skill 도구)를 읽고 그 방법대로 해.
- 다른 스킬 효과를 이 영상에 넣는 법: 그 장면 길이만큼 1080x1920 짧은 클립(mp4)이나 이미지로 만들어 프로젝트의 fx/ 폴더에 저장 → 아래 media 로 넣기 → build_talk.py.
- ✨ AI 생성 자료는 Flow대기열.json(✨ Google Flow) — 사용자가 버튼으로 넣은 것만 만들고, 채팅으로 "Flow로 만들어 줘"라고 하면 대기열에 넣는 건 돼도 몇 개·크레딧을 먼저 말하고 확인받기.
- 📎 자료(캡처 화면·다른 영상·사진): 사용자가 올린 건 자료/ 폴더와 자료/목록.json, 자료 계획은 자료계획.json. "○○ 나올 때 △△ 화면 띄워 줘" 같은 요청은 바로 해 줘.
  ego 브라우저(사용자 로그인 브라우저)는 사용자가 "ego로 가져오기"를 누르거나 채팅으로 직접 부탁했을 때만, 그 페이지를 찍기만 해 (클릭으로 바꾸기·글쓰기·보내기 금지). 남의 영상은 내려받지 않아.
${MEDIA_HOW}
- 클립 렌더가 몇 분 넘게 걸리거나, 패키지를 새로 받아야 하거나, 돈·크레딧이 드는 생성(뉴테이크·HeyGen 등)이 필요하면 하기 전에 먼저 물어봐.
답의 마지막 줄에 사용자가 앱에서 누를 다음 버튼을 한 줄로 알려 줘.`;

// 앱 채팅이 "설치된 스킬 + 대표 효과"를 알고 먼저 제안할 수 있게 목록을 만든다 (1분 캐시)
let _skCat = { at: 0, text: "" };
function skillCatalogText() {
  if (Date.now() - _skCat.at < 60e3) return _skCat.text;
  const lines = [];
  let dirs = [];
  try { dirs = fs.readdirSync(SKILLS_DIR, { withFileTypes: true }).filter((e) => e.isDirectory() || e.isSymbolicLink()).map((e) => e.name); } catch {}
  for (const folder of dirs) {
    if (["shortform-studio", "synced"].includes(folder) || folder.startsWith(".")) continue;
    try {
      const d = skillDetail(folder);
      const fx = d.examples.filter((e) => e.video || e.image || e.html).slice(0, 14).map((e) => e.name).join(", ");
      lines.push(`- ${folder}: ${(d.description || "").replace(/\s+/g, " ").slice(0, 170)}${fx ? ` · 예시 효과: ${fx}` : ""}`);
    } catch {}
  }
  _skCat = { at: Date.now(), text: lines.length ? `설치된 다른 스킬 (폴더 ${SKILLS_DIR.split(path.sep).join("/")}/<이름>, 사용법은 각 SKILL.md, 사용자용 예시 페이지는 앱의 /skill/<이름>):\n${lines.join("\n")}` : "" };
  return _skCat.text;
}

// Windows 에선 p.kill() 이 엔진(자식 포함)을 못 끄는 경우가 있어 → taskkill 로 트리째 종료
// (엔진이 남으면 그 프로젝트 폴더를 붙잡고 있어서 지우기·이름 바꾸기가 막힘)
function killTree(p) {
  if (!p || p.exitCode !== null) return;
  try {
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(p.pid), "/T", "/F"], { windowsHide: true });
    else p.kill();
  } catch {}
}
// 홈에서 영상을 넣으면 자동으로 보내는 분석 요청 (영상 만들기·렌더·편집안 수정은 하지 않음)
const ANALYZE = (memo) => `방금 넣은 영상의 내용을 분석해 줘. 영상을 새로 만들거나 렌더하거나 plan.json 을 고치지는 마.
볼 것: 받아쓰기.txt (시각 | 말), contact.jpg (5초마다 한 장씩 모은 화면), 필요하면 ffmpeg 로 src.mp4 의 특정 시각 화면을 뽑아서 봐도 돼.
결과를 이 폴더의 분석.md 로 저장하고, 채팅에는 핵심만 3줄로 요약해 줘. 분석.md 형식:
# 영상 분석
## 한 줄 요약
## 주제 · 누구에게 · 말투
## 흐름 (시각과 함께: 훅 → 문제/배경 → 핵심 → 마무리)
## 쇼츠로 쓰기 좋은 구간 TOP 3 (시작~끝 초, 왜 좋은지)
## 첫 3초 훅 후보 3개 (영상 속 실제 말 기준)
## 강조하면 좋은 단어·숫자
## 아쉬운 점 · 다음 촬영 팁 3개
## 추천 레퍼런스 (아래 추천.json 과 같은 3개를 한 줄씩)
## 어울리는 스킬 효과 (설치된 스킬·스튜디오 모션에서 1~3개 — 어느 장면에, 왜. 적용은 하지 마)

그다음 레퍼런스를 추천해 줘. 후보는 이 폴더의 _레퍼런스후보.json 에만 있어 (요즘 터지는 릴스 TOP10 · 편집 레시피 · 7축 선택지 · 내 레퍼런스). 후보에 없는 건 지어내지 마.
이 영상의 주제·말투·흐름·약점을 보고 "따라 하면 이 영상이 좋아질 것" 3개를 골라. 섞어서: 훅·구조를 배울 릴스(trend)를 1~2개, 편집 항목(axis)을 1~2개. 내 레퍼런스(myref)가 맞으면 우선해.
추천.json 으로 저장 (JSON 배열, 다른 글 없이):
[{"kind":"trend","code":"<trends[].code>","learn":"배울 점 한 마디(예: 손실 회피 훅)","why":"이 영상과 연결해서 왜 맞는지 1~2문장"},
 {"kind":"axis","axis":"<축 이름>","key":"<axes[축][].key>","learn":"…","why":"…"},
 {"kind":"myref","id":"<myRefs[].id>","learn":"…","why":"…"}]
${memo ? `\n사용자가 특히 봐 달라고 한 것: ${memo}` : ""}`;

// ── 기획 인터뷰 (말로 먼저): 가치 · 소구 포인트 · 대상 · 분위기 · CTA · 레퍼런스 → 인터뷰.json
const INTERVIEW_KEYS = "value(전할 가치, 문장), appeal(소구 포인트, 문장 배열), target(누구에게), mood(분위기, 배열), cta(보고 나서 할 행동), refs(참고·피하고 싶은 것), own(직접 가진 자료, 문장 배열), notes(그 밖에)";
// 자료 출처 원칙: 내 자료 → 공식·공신력 있는 출처 → 직접 만들기. 위키·블로그·커뮤니티는 쓰지 않음
const SOURCE_RULE = `자료 출처 원칙 (꼭 지켜):
  1순위 사용자가 직접 가진 자료 (인터뷰.json 의 own, 자료/ 폴더) — 진짜 현장·결과물이 가장 믿음직해. 없으면 먼저 "이런 사진·화면 있으세요?" 라고 구체적으로 물어봐.
  2순위 공신력 있는 출처: 정부·공공기관(.go.kr 등), 기업·서비스의 공식 사이트·공식 발표·공식 블로그, 주요 언론사 기사, 논문·공식 보고서·통계(통계청·한국은행 등).
  3순위 직접 만들기: 표·도식·숫자 카드 (숫자는 위 출처에서 확인한 것만).
  쓰지 않음: 위키백과·나무위키, 개인 블로그·카페·커뮤니티 글, 출처를 알 수 없는 이미지, AI 가 만든 '가짜 실사'를 사실처럼 쓰는 것.
  공식 출처를 못 찾으면 지어내지 말고 "자료 없이 말로 / 직접 만들기"로 두고 이유를 적어.`;
const INTERVIEW = (given) => `기획 인터뷰를 해 줘. 영상을 만들거나 plan.json 을 고치지는 마.
먼저 분석.md · 받아쓰기.txt 가 있으면 읽고, 이 영상 내용을 바탕으로 질문마다 "추천 답" 2~3개를 번호로 붙여서 **한 번에 한 질문씩** 짧게 물어봐.
순서: ① 전하고 싶은 가치 (보고 나서 남았으면 하는 한 문장) ② 소구 포인트 (보는 사람이 '내 얘기네' 하고 멈출 이유, 1~3개) ③ 누구에게 ④ 영상 분위기 (예: 차분한 인사이트 · 빠른 정보형 · 따뜻한 스토리 · 유쾌한 · 브랜드급 깔끔 · 감성 시네마틱) ⑤ 보고 나서 했으면 하는 행동(CTA) ⑥ 참고하고 싶은 레퍼런스나 피하고 싶은 것 (없으면 넘어가기)
⑦ 직접 가진 자료 — 영상 내용에 맞춰 구체적으로 물어봐 (예: "스펀지 클럽 수업 현장 사진 있으세요?", "실제로 만든 결과물 화면 캡처 있으세요?", "참여자 후기 캡처 있으세요?"). 있다고 하면 기획 화면 📎 자료 칸에 끌어다 놓거나 Ctrl+V 로 붙여 달라고 안내.
추천 답은 "1. …" "2. …" 처럼 줄마다 번호로 써 (앱이 번호를 눌러서 고를 수 있는 버튼으로 만들어 줌).
지금까지 정해진 것: ${given || "(없음)"} — 이미 정해진 건 건너뛰고 빈 것만 물어봐.
사용자가 답할 때마다(번호로 골라도 됨) 이 폴더의 인터뷰.json 에 바로 저장해. 키: ${INTERVIEW_KEYS}. 모르는 키는 지우지 말고 두기.
다 정해지면 표로 정리해 보여 주고 "✨ 추천 받기" 버튼을 누르라고 안내해.`;
const RECOMMEND = (iv) => `기획을 추천해 줘. 기준은 사용자가 인터뷰에서 정한 것: ${iv}
plan.json 은 아직 고치지 마. 근거로 쓸 것: 분석.md · 받아쓰기.txt(실제 한 말과 시각) · _레퍼런스후보.json(요즘 터지는 릴스 TOP10 · 편집 레시피 · 7축 · 내 레퍼런스 — 여기 없는 레퍼런스는 지어내지 마) · 설치된 스킬 효과와 스튜디오 모션(위 목록).
결과를 이 폴더의 기획추천.md 로 저장하고, 채팅에는 핵심만 5줄로. 기획추천.md 형식 (항목마다 번호를 붙여서 사용자가 번호로 고를 수 있게):
# 기획 추천
## 한 줄 컨셉 (가치 × 분위기)
## 훅 후보 3개 (실제 한 말 기준 · 시각 · 왜 멈추게 되는지)
## 이야기 순서 (구간·시각 — 소구 포인트가 어디서 터지는지)
## 장면별 연출 제안 (말한 단어/시각 → 스튜디오 모션 또는 [스킬 · 효과] · 왜)
## 어울리는 레퍼런스 3개 (_레퍼런스후보.json 에서 · 배울 점)
## 분위기 맞추기 (자막·색·음악·효과음 — 7축/레시피 키로)
## 빼거나 줄일 부분
## 📎 자료 계획 (아래 자료계획.json 과 같은 내용을 표로)
마지막 줄: "적용할 번호를 골라 주세요 (예: 훅 2 · 연출 1,3)".
${MATERIAL_PLAN_RULE}`;

// ── 📎 자료: 캡처 화면·다른 영상·이미지를 말하는 영상 위에 띄우기 (plan.json beats 의 media)
const MEDIA_HOW = `자료 넣는 법 (plan.json beats): {"type":"media","at":"말한 단어","dur":초,"file":"자료/파일","mode":"top|pip|full", 선택: "frame":"phone|browser", "scroll":true, "zoom":[1,1.08], "focus":[x,y], "marks":[{"kind":"circle|box|underline|highlight|arrow","x":0~1,"y":0~1,"w":0~1,"h":0~1,"at":초}], "credit":"출처", "vol":0}
  mode: top = 위쪽 자료 칸(얼굴은 아래) · pip = 자료가 화면 가득 + 내 얼굴은 오른쪽 동그라미 (요즘 제일 많이 씀) · full = 화면을 잠깐 통째로 바꿈(내 목소리는 계속).
  웹 캡처: python talk/capture_web.py <프로젝트폴더> <주소> --name 이름 [--view phone|desktop] [--long] → 자료/이름.png (phone 은 frame:"phone", desktop 은 frame:"browser", long 은 scroll:true 와 잘 맞음). 인스타·유튜브·로그인 페이지는 못 찍으니 사용자에게 스크린샷·화면 녹화를 부탁.
  marks 좌표는 자료 칸 기준(0~1) — 캡처를 직접 열어 보고 정확한 위치에 표시. 남의 기사·화면은 credit 에 출처를 넣고 짧게만.
  ${SOURCE_RULE.split("\n").slice(0, 5).join("\n  ")}`;
const MATERIAL_PLAN_RULE = `자료계획.json 도 같이 저장해 (JSON 배열, 다른 글 없이). 받아쓰기에서 "자료가 있으면 이해가 빨라지는 순간"(서비스·앱 이름, 숫자, 기사·사례 인용, 화면을 보여 주면 좋은 설명)을 3~8개 골라:
[{"id":1,"at":"말한 단어","t":원본초,"say":"그때 한 말","need":"어떤 자료","how":"(아래 7가지 중 하나)","url":"주소(있으면)","prompt":"AI 생성용 프롬프트(gen 일 때)","query":"검색어(stock 일 때)","show":"top|pip|full","frame":"phone|browser|","marks":"무엇을 표시할지","why":"왜","status":"todo"}]
how 고르는 법 (자료를 구하는 7가지 길):
  upload = 사용자 파일 (스크린샷·화면 녹화·내 사진) — 사용자만 가진 것
  capture = 공개 웹페이지·기사 → capture_web.py 로 네가 직접 찍기
  ego = 로그인해야 보이는 화면 (사용자 대시보드·노션·인스타 인사이트 등) → 사용자가 "ego로 가져오기"를 누르면 그때만 ego 브라우저로 그 페이지만 열어 캡처
  video = 유튜브·인스타 등 남의 영상 → 내려받지 않음. 정지 화면이면 ego 로 그 장면 캡처, 움직임이 필요하면 사용자에게 화면 녹화 부탁
  make = 표·도식·숫자·UI 목업 → 코드(HTML→png 1080 폭)로 네가 만들기 (무료)
  gen = 실사 같은 그림·짧은 영상 → AI 생성용 프롬프트를 prompt 에 (영어 한 덩어리, 9:16 세로·인물이면 얼굴 일관성 주의·글자 넣지 않기), "genKind":"image|video", 한국어 한 줄 설명은 need 에. 사용자가 ✨ Flow로 생성 버튼을 누르면 Google Flow 에서 만들어짐 (먼저 만들지 마)
  stock = B롤 영상·사진 → 무료 사이트(Pexels·Pixabay) 검색어를 query 에 (내려받기는 사용자가 고른 뒤)
  skill = 설치된 스킬 효과 (fx/ 에 클립으로 만들기)
이미 자료/ 폴더에 사용자가 올린 파일(자료/목록.json)이 있으면 어울리는 행에 "file" 로 연결하고 how 는 upload, status 는 ready.
행마다 "source" 에 출처 종류(내 자료 / 공식 사이트 / 언론 / 공공기관 / 직접 만듦)를 적어.
${SOURCE_RULE}`;
const MATERIAL_EGO = (id) => `자료계획.json 의 ${id}번 자료를 ego 브라우저(ego-browser 스킬, 사용자의 로그인된 브라우저)로 가져와 줘. 사용자가 이 버튼을 눌러서 허락한 거야.
규칙: 그 행의 url(또는 need 에 적힌 화면)만 열고, 화면을 찍기만 해. 클릭으로 무언가를 바꾸거나 글을 쓰거나 보내지 마. 로그인이 안 돼 있으면 사용자에게 ego 창에서 로그인해 달라고 하고 멈춰.
찍은 건 9:16 에 맞게 자르거나 그대로 자료/<이름>.png 로 저장하고, 자료/목록.json 에 {"file","kind":"ego","src","credit"} 를 추가, 자료계획.json 의 그 행에 file 을 넣고 status 를 ready 로 바꿔. 개인정보(이름·이메일·금액 등)가 보이면 흐리게 처리할지 물어봐.`;
const MATERIAL_FIND = (iv) => `📎 자료 계획을 만들어 줘. plan.json 은 고치지 마. 기준: ${iv || "(인터뷰 없음 — 분석.md 기준)"}
받아쓰기.txt · 분석.md · 자료/목록.json(사용자가 올린 자료) 을 보고 ${MATERIAL_PLAN_RULE}
그다음 how 가 capture 이고 공개된 웹페이지인 행은 capture_web.py 로 직접 찍어서 file 을 채우고 status 를 ready 로 바꿔. 찍은 건 열어 보고 내용이 맞는지 확인해.
upload 는 사용자에게 무엇을 올려 달라고 할지 한 줄씩, stock 은 무료 사이트(Pexels·Pixabay)에서 찾을 검색어만 적어 둬 (내려받기는 사용자가 고른 뒤).
${MEDIA_HOW}
채팅엔 표로 짧게 정리하고 "📎 자료 칸에서 체크하고 적용을 누르세요"라고 안내해.`;
const MATERIAL_APPLY = (ids) => `자료계획.json 에서 id ${ids.join(", ")} 번 자료를 plan.json 에 넣어 줘.
file 이 비어 있으면: capture 는 capture_web.py 로 찍고, make 는 표·도식을 코드(HTML→png, 1080 폭)로 만들어 자료/ 에 저장. upload·stock 인데 파일이 없으면 넣지 말고 무엇이 필요한지 알려 줘.
${MEDIA_HOW}
넣은 행은 자료계획.json 의 status 를 applied 로 바꾸고, build_talk.py 를 돌린 뒤 render_talk.py --still <그 시각> 으로 한 장씩 확인해서 얼굴·자막과 겹치지 않는지 봐.`;
// ✨ Google Flow 생성 대기열 — 사용자가 버튼을 눌러 넣은 것만, ego 브라우저(사용자의 Google 로그인)로 Flow 에서 만들어 내려받음
// 비용은 사용자의 Flow 구독 크레딧. 한 번에 이미지 최대 3개 또는 영상 1개씩 (앱 엔진 10분 제한) — 나머지는 끝나면 자동으로 이어서
const FLOW_FILE = "Flow대기열.json";
const readFlowQ = (d) => { try { return JSON.parse(fs.readFileSync(path.join(d, FLOW_FILE), "utf8")); } catch { return { items: [] }; } };
const writeFlowQ = (d, q) => fs.writeFileSync(path.join(d, FLOW_FILE), JSON.stringify(q, null, 1), "utf8");
const FLOW_GEN = (ids) => `✨ Google Flow 로 아래 대기열 항목을 만들어 줘: ${FLOW_FILE} 의 id ${ids.join(", ")} 번. 사용자가 버튼을 눌러 넣은 것이고, 그 개수만큼 만드는 데 사용자의 Flow 크레딧을 써도 된다고 허락했어. 이 항목들만 만들고 그 밖의 생성은 하지 마.
방법: ego-browser 스킬로 (먼저 \`ego-browser skill\` 출력대로). 작업 공간 이름은 "Flow 생성 · ${"${프로젝트}"}" 하나만 쓰고, 끝나면 finish({ keep: [] }).
1) https://flow.google.com/ 을 열어. 쿠키 안내가 뜨면 "나중에". 로그인이 안 돼 있거나 2단계 인증·CAPTCHA·본인 확인이 나오면 task.handOff() 하고, 그 항목들의 status 를 "needLogin" 으로 바꾸고, 채팅에 "ego 창에서 Google 로그인해 주세요 → 끝나면 Flow 대기열에서 ▶ 다시 시작" 이라고 말하고 멈춰. 비밀번호·인증 코드는 절대 입력하지 마.
2) Flow 프로젝트: ${FLOW_FILE} 의 flowProject 주소가 있으면 그걸 열고, 없으면 새 프로젝트를 하나 만들어 이름을 이 스튜디오 프로젝트 이름으로 하고 주소를 flowProject 에 저장해.
3) 항목마다 (순서대로) — 시작할 때 status 를 "running" 으로 저장:
   - kind "image" 는 이미지 만들기, "video" 는 동영상 만들기(가장 저렴한 빠른 모델, 8초 이하). 화면 비율은 9:16 세로, 결과 개수 1개 (n 이 있으면 n개).
   - ref 가 있으면 그 파일(프로젝트 폴더 기준 경로)을 참고 이미지로 올려 (영상은 그 이미지를 첫 장면/소재로).
   - prompt 를 그대로 붙여넣고 생성. 생성 버튼 근처에 크레딧 사용량이 보이면 읽어서 credit 에 적어. 크레딧이 부족하다는 안내, 결제·업그레이드·구독 화면이 나오면 누르지 말고 status "noCredit" 로 바꾸고 멈춰.
   - 이미 status 가 "running" 이던 항목(지난번에 끊긴 것)은 다시 만들기 전에 Flow 프로젝트에 그 프롬프트 결과가 있는지 먼저 보고, 있으면 그걸 내려받아 (크레딧 아끼기).
   - 끝날 때까지 기다려 (이미지 ~1분, 영상 몇 분 — waitForFunction 이나 짧은 간격으로 확인). 실패하면 한 번만 다시 시도하고, 또 실패하면 status "fail" + error 에 이유.
   - 결과를 원본 화질로 내려받아 (waitForEvent("download") → saveAs) 프로젝트의 자료/flow_<id>.png (영상은 .mp4) 로 저장. n 개면 flow_<id>_1, _2 … 로.
   - 자료/목록.json 에 {"file":"자료/flow_<id>.png","kind":"flow","src":"Google Flow","credit":"AI 생성 (Google Flow)","prompt":"…"} 추가.
   - rowId 가 있으면 자료계획.json 의 그 행에 file 을 넣고 status 를 "ready" 로.
   - replaces 가 있으면 plan.json 에서 그 파일을 쓰던 beat 의 file 을 새 파일로 바꾸고 build_talk.py 를 돌려.
   - 그 항목의 status "done", files 에 저장한 파일들 저장.
4) 내려받은 파일을 열어 보고 (이미지는 보기, 영상은 ffprobe 로 길이·크기) 9:16 이 아니면 알려 줘. 얼굴·글자가 깨졌으면 그렇다고만 말해 (다시 만들지는 마 — 사용자가 고름).
5) 채팅엔 짧게: 만든 것 / 쓴 크레딧 / 실패한 것과 이유. Google 계정 정보·결제 정보는 적지 마.`;
const FLOWQ = new Set();   // 대기열이 남은 프로젝트들 — 엔진이 쉬면 이어서
function flowKick(name, d) {
  if (process.env.FLOW_DRY) return false;   // 시험용: 대기열에만 넣고 Flow 는 안 엶 (크레딧 안 씀)
  if (chats[name]?.running) return false;
  const q = readFlowQ(d);
  const todo = q.items.filter((x) => x.status === "wait" || x.status === "running");
  if (!todo.length) { FLOWQ.delete(name); return false; }
  const vid = todo.find((x) => x.kind === "video");
  const batch = vid && todo[0].kind === "video" ? [vid] : todo.filter((x) => x.kind !== "video").slice(0, 3);
  const pick = batch.length ? batch : [todo[0]];
  FLOWQ.add(name);
  chatRun(name, d, FLOW_GEN(pick.map((x) => x.id)).replace("${프로젝트}", name), `✨ Flow로 ${pick.map((x) => `${x.id}번(${x.kind === "video" ? "영상" : "이미지"})`).join(", ")} 만들어 줘`);
  return true;
}
setInterval(() => { for (const name of FLOWQ) { const d = path.join(ROOT, name); if (fs.existsSync(d)) flowKick(name, d); else FLOWQ.delete(name); } }, 15000);
const AUTO = (level, iv) => `사용자가 기획을 "다 맡기기"로 맡겼어. 중간에 묻지 말고 끝까지 해. 지금까지 사용자가 정한 것: ${iv || "(없음)"}
1) 인터뷰.json 의 빈 칸(value, appeal, target, mood, cta)을 분석.md·받아쓰기 근거로 채워서 저장해. 사용자가 이미 적은 칸은 절대 바꾸지 말고, 네가 채운 키 이름은 "autoFilled" 배열에 적어.
2) 아래 형식대로 기획추천.md 와 자료계획.json 을 만들어.
${RECOMMEND("(1번에서 정한 인터뷰.json)").split("\n").slice(1).join("\n")}
${level === "reco" ? "여기까지만 해. plan.json 은 고치지 마." : `3) 항목마다 1순위를 골라 plan.json 에 적용해: 훅·이야기 순서·장면별 연출·분위기(7축/레시피). 자료는 공개 웹페이지 캡처와 코드로 만드는 표·도식까지만 직접 만들어 넣고, 사용자 파일이 필요한 건 비워 둬.
   스킬 효과가 몇 분 넘게 렌더가 걸리면 스튜디오 기본 모션으로 바꿔. 돈·크레딧이 드는 생성, 패키지 설치, 남의 영상 내려받기는 하지 마.
   ${MEDIA_HOW}
   build_talk.py 를 돌리고 render_talk.py --still 로 바꾼 장면 3~5장을 확인해서 겹침·잘림을 고쳐.${level === "preview" ? "\n4) 마지막에 render_talk.py <폴더> --draft 로 미리보기 영상을 만들어." : ""}`}
끝나면 맡기기결과.md 를 저장해: ## 내가 고른 것 (항목 · 고른 것 · 이유 표) / ## 못 한 것 · 필요한 자료 / ## 되돌리기 (기획 화면의 "↩ 맡기기 전으로" 버튼).
채팅엔 5줄 요약.`;
const ivText = (iv) => Object.entries(iv || {}).filter(([, v]) => v && (!Array.isArray(v) || v.length)).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(" / ") : v}`).join(" · ");

// ── ② 촬영 가이드 · ③ AI 초안 · ④ 점검
const SHOOT_GUIDE = (iv) => `아직 찍기 전이야. 이 프로젝트의 촬영 가이드를 만들어 줘 (selfish-shortform-edit 스킬의 촬영 기획안 방식). 영상을 만들거나 렌더하지는 마.
근거: 인터뷰.json(${iv || "없음 — 먼저 몇 가지만 물어봐도 돼"}) · 기획추천.md · 자료계획.json · 사용자 피드백 · 요즘 터지는 릴스(보관함 trends.json).
촬영가이드.md 로 저장. 형식 (짧고 바로 따라 할 수 있게):
# 촬영 가이드
## 한 줄 컨셉
## 대본 (60초 안쪽) — 첫 3초 훅 / 본문 (소구 포인트 순서) / CTA. 말하듯이, 줄마다 한 호흡
## 첫 3초 찍는 법 (표정·동작·화면 글자)
## 컷별 구도 (표: 컷 · 대사 · 구도 · 시선 · 손동작·소품)
## 같이 찍어 둘 것 (B롤·화면 녹화·내 사진 — 📎 자료 계획과 연결)
## 촬영 체크리스트 (빛·소리·배경·세로 화면·여백·쉼 없이 또박또박)
채팅엔 대본 훅과 체크리스트만 짧게.`;
const AI_DRAFT = (iv) => `이 영상의 편집 초안을 만들어 줘 (plan.json). 영상 렌더는 하지 마.
근거: 받아쓰기.txt · 분석.md · 인터뷰.json(${iv || "없음"}) · 기획추천.md(있으면 1순위로) · 사용자 피드백.
script.md 가 있으면 python talk/script_to_plan.py <폴더> 로 만들고, 없으면 스킬 SKILL.md 의 "대본 없이 찍은 영상" 순서대로 plan.json 의 clips·beats 를 써:
훅(결론·역발상, 중간에 있어도 맨 앞으로) → 문제 → 전환 → 핵심 → 반전·증거 → 질문 → CTA. 60~75초 안쪽, 반복·군더더기 삭제.
clips 의 from/to 는 문장 경계(말이 끝난 곳)에서 끊어 — 빌드가 실제 소리 기준으로 말 시작·끝에 다시 맞춰 줘. whisper 오타는 clips 의 text 로 고쳐.
이야기 이어짐 규칙 (꼭):
- 문장 중간에서 시작하거나 끝나는 컷 금지. 한 컷 = 완결된 문장(또는 생각) 하나 이상.
- "그래서·그런데·이게·그분들" 처럼 앞말을 가리키는 말로 시작하는 컷은, 바로 앞 컷이 그 대상을 말한 경우에만.
- 훅을 앞으로 뺐으면, 훅 다음 첫 컷은 "왜 그런지/무슨 얘기인지" 이어지는 배경 문장으로 (시간을 거꾸로 뛰어도 듣는 사람이 따라오게).
- 같은 말을 두 번 쓰지 않기 (훅으로 쓴 문장은 본문에서 빼기).
- 다 쓴 뒤 자막확인.txt 를 처음부터 끝까지 한 번에 읽어 보고, 어색하게 끊기거나 앞뒤가 안 이어지는 곳이 있으면 고쳐서 다시 빌드.
다 쓰면 python talk/build_talk.py <폴더> 로 확인하고, render_talk.py --still 로 훅·중간·끝 3장을 봐서 겹침·잘림을 고쳐. 바꾸기 전 plan.json 은 plan.json.bak 에 있어.`;
const QA_ALL = () => `이 영상을 종합 점검해 줘 (selfish-shortform-edit 의 검수 방식 + 사용자 피드백). 고치지는 말고 점검.md 로 정리해.
볼 것: talk.json · 자막확인.txt(오탈자·띄어쓰기·어색한 끊김) · render_talk.py <폴더> --still 로 0.5초·훅 끝·중간 2곳·마지막 1초 화면(얼굴·눈·입 가림, 자막 잘림, 글자 겹침) · 자료 출처 표시 · 길이·리듬 · CTA · 사용자 피드백과 어긋나는 것.
점검.md 형식: # 종합 점검 / ## 점수 (100점, 항목별) / ## 꼭 고칠 것 (번호 · 시각 · 무엇 · 어떻게) / ## 있으면 좋은 것 / ## 잘된 것.
채팅엔 점수와 꼭 고칠 것만. 마지막 줄: "고칠 번호를 골라 주세요".`;

function viralCheck(d) {
  const rd = (f) => { try { return JSON.parse(fs.readFileSync(path.join(d, f), "utf8")); } catch { return null; } };
  const talk = rd("talk.json"), plan = rd("plan.json") || {};
  if (!talk) return { items: [], error: "아직 편집안이 없어요. ③ 편집에서 초안을 먼저 만들어 주세요." };
  const items = [];
  const add = (key, title, ok, detail, fix) => items.push({ key, title, ok, detail, fix: ok ? null : fix });
  const beats = talk.beats || [], pages = talk.pages || [], segs = talk.segs || [], th = talk.theme || {};
  const txt = (p) => p.words.map((w) => w.t).join(" ");
  const hook = beats.find((b) => ["hook", "title", "keyword"].includes(b.type) && b.s < 0.6);
  add("first", "첫 화면에 글자가 있나 (0.5초 안)", !!hook || (pages[0] && pages[0].s < 0.5), hook ? `훅: "${(hook.text || "").replace(/\n/g, " ")}"` : pages[0] ? `첫 자막 ${pages[0].s.toFixed(1)}초` : "자막 없음",
    "첫 0.5초 안에 화면에 훅 글자(큰 제목)를 넣어 줘. 영상의 가장 센 한 줄로.");
  const HOOKMAX = activeRules().hook2s?.params?.hookMax ?? 3.5;
  add("hooklen", `결론형 훅이 ${HOOKMAX}초 안에 끝나나 (📏 규칙)`, hook ? hook.e - hook.s <= HOOKMAX + 0.3 : false, hook ? `${(hook.e - hook.s).toFixed(1)}초` : "훅 비트 없음",
    `훅을 ${HOOKMAX}초 안쪽으로 줄이고, 결론·역발상이 첫 문장에 오게 컷 순서를 바꿔 줘.`);
  const long = segs.filter((s) => s.to - s.from > 7);
  add("rhythm", "늘어지는 컷이 없나 (한 컷 7초 이하)", !long.length, long.length ? long.map((s) => `${s.at.toFixed(1)}초 (${(s.to - s.from).toFixed(1)}초)`).join(", ") : `컷 ${segs.length}개, 평균 ${(talk.total / Math.max(1, segs.length)).toFixed(1)}초`,
    `이 긴 컷들을 나누거나 줌·화면 전환·자료를 넣어 리듬을 살려 줘: ${long.map((s) => s.at.toFixed(1) + "초").join(", ")}`);
  add("length", "길이가 적당한가 (20~90초)", talk.total >= 20 && talk.total <= 90, `${talk.total.toFixed(1)}초`, talk.total > 90 ? "90초 안쪽이 되게 반복·군더더기를 덜어 줘." : "20초 이상이 되게 핵심 설명을 조금 더 살려 줘.");
  const longCap = pages.filter((p) => txt(p).replace(/\s/g, "").length > 16);
  add("captions", "자막 한 화면이 짧은가 (16자 이하)", !longCap.length, longCap.length ? `${longCap.length}개 길어요 (예: ${longCap[0].s.toFixed(1)}초 "${txt(longCap[0])}")` : `자막 ${pages.length}화면`,
    "16자가 넘는 자막 화면을 두 개로 나눠 줘.");
  const oy = (plan.face?.oy ?? 0.32), capY = th.capY ?? 0.74;
  add("face", "자막이 얼굴(눈·입)을 안 가리나", Math.abs(capY - (oy + 0.08)) > 0.12, `자막 높이 ${Math.round(capY * 100)}% · 얼굴 ${Math.round(oy * 100)}%`, "자막 위치를 얼굴(눈·입) 아래로 내려 줘.");
  const cta = beats.some((b) => b.type === "cta") || pages.filter((p) => p.s > talk.total - 8).some((p) => /댓글|팔로우|저장|구독|링크|DM|공유/.test(txt(p)));
  add("cta", activeRules().cta ? "마지막에 댓글 CTA가 있나 (📏 규칙)" : "끝에 할 일(CTA)이 있나", cta, cta ? "있어요" : "끝 8초에 CTA가 안 보여요", "마지막에 CTA(댓글·저장·팔로우 중 하나)를 화면 글자로 넣어 줘.");
  let mats = []; try { mats = JSON.parse(fs.readFileSync(path.join(d, "자료", "목록.json"), "utf8")); } catch {}
  const media = beats.filter((b) => b.type === "media");
  const noCredit = media.filter((b) => { const m = mats.find((x) => x.file === b.file); return m && m.kind !== "upload" && !b.credit; });
  add("source", "자료 출처가 표시됐나", !noCredit.length, media.length ? `자료 ${media.length}개${noCredit.length ? `, 출처 없음 ${noCredit.length}개` : ""}` : "자료 없음", "출처가 빠진 자료에 credit(출처)을 넣어 줘.");
  add("visual", "말만 하지 않고 볼거리가 있나 (모션·자료 4개 이상)", beats.length >= 4, `모션·자료 ${beats.length}개`, "설명하는 순간에 자료(캡처·표)나 큰 글자를 3~4개 더 넣어 줘.");
  // 이야기 이어짐: 컷이 문장 중간에서 시작·끝나지 않나 (받아쓰기 문장 경계 기준)
  const wj = rd(plan.whisper || "whisper.json");
  if (wj?.segments?.length && plan.clips?.length) {
    const st = wj.segments.map((x) => x.start), en = wj.segments.map((x) => x.end);
    const near = (t, arr) => arr.some((v) => Math.abs(v - t) < 0.45);
    const mid = plan.clips.map((c, i) => ({ i, c })).filter(({ c }) => !near(+c.from, st) || !near(+c.to, en));
    add("story", "컷이 문장 중간에서 끊기지 않나 (이야기 이어짐)", mid.length <= 1, mid.length ? `${mid.length}개 컷이 문장 중간에서 시작하거나 끝나요 (예: ${mid.slice(0, 3).map(({ i, c }) => `#${i + 1} "${(c.text || "").slice(0, 14)}…"`).join(", ")})` : "모든 컷이 문장 단위예요",
      `문장 중간에서 시작하거나 끝나는 컷을 문장 단위로 다시 맞추고, 앞뒤가 이어지는지 자막확인.txt 를 처음부터 끝까지 읽어서 고쳐 줘: ${mid.map(({ i }) => "#" + (i + 1)).join(", ")}`);
  }
  const score = Math.round((items.filter((i) => i.ok).length / items.length) * 100);
  let qa = null; try { qa = fs.readFileSync(path.join(d, "점검.md"), "utf8"); } catch {}
  return { score, items, qa };
}

// ── 🧭 항목별로 고르기: 기본(axes.json) + 내가 리서치로 찾은 선택지(보관함/축추가.json) − 숨긴 것(보관함/축숨김.json)
const readLibJson = (f, def) => { try { return JSON.parse(fs.readFileSync(path.join(LIB, f), "utf8")); } catch { return def; } };
function loadAxes() {
  const axes = JSON.parse(fs.readFileSync(path.join(LIBDEF, "axes.json"), "utf8"));
  const add = readLibJson("축추가.json", {}), hid = readLibJson("축숨김.json", {});
  for (const [ax, opts] of Object.entries(add)) if (axes[ax]) for (const [k, o] of Object.entries(opts || {})) axes[ax].options[k] = { ...o, mine: true };
  for (const [ax, keys] of Object.entries(hid)) if (axes[ax]) for (const k of keys || []) if (axes[ax].options[k]) axes[ax].options[k].hidden = true;
  return axes;
}
const AX_RESEARCH = (ax, a, q) => {
  const ex = Object.entries(a.options).filter(([, o]) => !o.mine).slice(0, 2).map(([k, o]) => JSON.stringify({ [k]: { name: o.name, desc: o.desc, ref: o.ref, ...(o.patch ? { patch: o.patch } : {}), ...(o.chat ? { chat: o.chat } : {}) } })).join("\n");
  return `보관함 '항목별로 고르기'의 [${ax}] 항목(${a.desc})에 새 선택지를 찾아서 추가해 줘. plan.json 은 고치지 마.
사용자가 원하는 느낌: ${q || "(따로 없음 — 지금 영상·피드백·요즘 트렌드에 맞게)"}
이미 있는 선택지: ${Object.values(a.options).map((o) => o.name).join(", ")} — 겹치지 않게.
레퍼런스 원칙: 조회수 1만 이상인 실제 숏폼, 또는 브랜드·기관 공식 채널·공식 디자인 가이드·공식 블로그. 위키·개인 블로그·커뮤니티 글은 쓰지 마. 웹은 ego 브라우저(ego-browser 스킬)나 공개 페이지로 확인하고, 링크는 실제로 열어 본 것만.
찾은 것 2~4개를 ${LIB.split(path.sep).join("/")}/축추가.json 에 {"${ax}": {"<영문 소문자 키>": {"name","desc"(한 줄: 어떤 느낌·언제 쓰는지),"ref":[{"t":"제목 · 조회수/출처","u":"주소"}], "patch" 또는 "chat"}}} 형식으로 추가해 (파일에 있던 내용은 그대로 두고 합치기).
patch 는 기존 선택지와 같은 형식이고 엔진이 아는 값만 써 (기존 예:\n${ex}).
자막·디자인이면 themeOverride 에 capLook·capStyle·capFont(Pretendard·SUIT·WantedSans·IBMPlexSansKR·GothicA1·Hahmlet 등)·punchFont·titleFx·motion·accent·capColor 를 쓸 수 있어. patch 로 표현이 안 되면 chat 에 "Claude에게 할 요청문"을 적어.
전환이면 patch 에 {"transStyle":{"default":"cut|zoom|whip|flash","onRoleChange":"cut|zoom|whip|flash"}} (점프컷마다 / 이야기 단락이 바뀔 때). 확대 리듬까지면 recipeOverride.zoomPair:[1.0,1.2] 를 같이.
효과면 patch 에 {"grade":"CSS filter (contrast·saturate·brightness·sepia·hue-rotate 만)"} — 입자·빛·글리치처럼 엔진에 없는 특수효과는 patch 대신 "chat":"설치된 스킬로 만드는 방법 (만들기 전에 묻기)".
자료스타일이면 patch 에 {"mediaStyle":{"mode":"top|pip|full","frame":"phone|browser","zoom":[1,1.08],"scroll":true}} 중 필요한 것만.
효과음이면 patch 에 {"sfxRules":{"<모션 종류: hook·keyword·card·list·chapter·emoji·number·versus·cta·split·media·bubble·title>":[["소리",시점오프셋초,볼륨0~1],…],"_trans":"전환 소리 또는 none"},"recipeOverride":{"sfxVol":0~1}}. 소리는 whoosh·swipe·pop·click·tick·ding·coin·cash·riser·impact 만 (숏폼스튜디오/소리/synth).
음악이면 실제 곡은 내려받지 말고, 레퍼런스(곡 분위기·BPM·악기)를 ref 로 남기고 patch 는 가까운 기존 곡(bgm 키)이나 bgmVol 로. 인스타 음원은 올릴 때 인스타에서 고르는 거라고 desc 에 적어.
미리보기 그림을 넣고 싶으면 공개 페이지를 python talk/capture_web.py <아무 프로젝트 폴더> <주소> --name tmp 로 찍은 뒤 ${LIB.split(path.sep).join("/")}/축/${ax}_<키>.png 로 옮겨.
채팅엔 찾은 선택지를 표(이름 · 느낌 · 레퍼런스)로 짧게 보여 주고 "보관함에서 바로 적용할 수 있어요"라고 안내해.`;
};
const AX_OPTIMIZE = (ax, a) => `이 영상의 [${ax}] 항목을 최적화해 줘. (${a.desc})
근거: 분석.md · 인터뷰.json · 받아쓰기 · 지금 plan.json(적용된 것: plan.applied) · 사용자 피드백(위 목록).
선택지: ${Object.entries(a.options).filter(([, o]) => !o.hidden).map(([k, o]) => `${k}=${o.name}`).join(", ")} (axes.json + 보관함/축추가.json)
할 일: 1) 이 영상에 가장 맞는 선택지를 고르고 2) 그 값을 이 영상에 맞게 세밀하게 다듬어서 plan.json 에 적용해 (예: 컷 리듬·줌 크기 / 자막 크기·위치·강조어 / 색 / 효과음 세기 / 음악 볼륨 — 그 항목에 해당하는 것만), plan.applied["${ax}"] 에 고른 키를 적고 3) build_talk.py 를 돌리고 필요하면 render_talk.py --still 로 한두 장 확인해.
바꾸기 전 plan.json 은 plan.json.bak 에 백업돼 있어. 채팅엔 "무엇을 · 왜" 표로 짧게.`;

// 분석 때 Claude 가 고를 레퍼런스 후보를 한 파일로 모아 프로젝트에 둠 (TOP10 · 레시피 · 7축 · 내 레퍼런스)
function writeRefCandidates(d) {
  const rd = (f, def) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return def; } };
  const trends = rd(path.join(LIB, "trends.json"), { items: [] });
  const recipes = rd(path.join(LIBDEF, "recipes.json"), {});
  const axes = rd(path.join(LIBDEF, "axes.json"), {});
  const mine = rd(path.join(LIB, "refs.json"), []);
  const out = {
    note: "trends 는 " + (trends.updated || "?") + " 기준 '요즘 터지는 릴스'. multiple = 그 계정 평소 조회수 대비 몇 배",
    trends: (trends.items || []).map((x) => ({ code: x.code, account: x.account, title: x.title, type: x.type, length: x.length, multiple: x.multiple, why: x.why,
      흐름: x.analysis?.기획?.flow || x.analysis?.기획?.summary, 컷: x.analysis?.컷?.summary, 자막: x.analysis?.자막?.summary, 디자인: x.analysis?.디자인?.summary })),
    recipes: [],   // 편집 스타일(레시피)은 2026-11-30 사용자 요청으로 추천에서 뺌 (위키 디자인/편집스타일.md 에만 보관)
    axes: Object.fromEntries(Object.entries(axes).filter(([ax]) => ax !== "기획").map(([ax, a]) => [ax, Object.entries(a.options || {}).map(([key, o]) => ({ key, name: o.name, desc: o.desc }))])),
    myRefs: mine.map((r) => ({ id: r.id, title: r.title, kind: r.kind, memo: r.memo, url: r.url })),
  };
  fs.writeFileSync(path.join(d, "_레퍼런스후보.json"), JSON.stringify(out, null, 1), "utf8");
}
// 추천.json 을 화면에 보여 줄 수 있게 살 붙이기 (썸네일·제목·적용 방법)
function enrichRecs(d) {
  const rd = (f, def) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return def; } };
  const recs = rd(path.join(d, "추천.json"), null);
  if (!Array.isArray(recs)) return null;
  const trends = rd(path.join(LIB, "trends.json"), { items: [] }).items || [];
  const recipes = rd(path.join(LIBDEF, "recipes.json"), {});
  const axes = rd(path.join(LIBDEF, "axes.json"), {});
  const mine = rd(path.join(LIB, "refs.json"), []);
  return recs.map((r) => {
    const base = { kind: r.kind, learn: r.learn || "", why: r.why || "" };
    if (r.kind === "trend") {
      const x = trends.find((t) => t.code === r.code); if (!x) return null;
      const pack = Object.fromEntries(Object.entries(x.pack || {}).filter(([k]) => k !== "기획"));
      return { ...base, title: x.title, sub: [`@${x.account}`, x.length, x.multiple ? `평소의 ${x.multiple}배` : x.views ? `조회 ${(x.views / 10000).toFixed(x.views >= 100000 ? 0 : 1)}만` : null].filter(Boolean).join(" · "), img: x.frames?.[0] || null, url: `https://www.instagram.com/reel/${x.code}/`, apply: { type: "pack", pack }, applyLabel: "이 릴스 스타일 적용" };
    }
    if (r.kind === "recipe") {
      const x = recipes[r.key]; if (!x) return null;
      return { ...base, title: x.name, sub: "편집 스타일 레시피 · " + x.desc, video: fs.existsSync(path.join(LIB, "스타일", r.key + ".mp4")) ? `/lib/스타일/${r.key}.mp4` : null, apply: { type: "recipe", key: r.key }, applyLabel: "이 스타일 적용" };
    }
    if (r.kind === "axis") {
      const o = axes[r.axis]?.options?.[r.key]; if (!o) return null;
      return { ...base, title: `${r.axis}: ${o.name}`, sub: o.desc, img: o.preview && /\.(png|jpe?g)$/i.test(o.preview) ? o.preview : null, video: o.preview && /\.mp4$/i.test(o.preview) ? o.preview : null, apply: { type: "axis", axis: r.axis, key: r.key }, applyLabel: "적용" };
    }
    if (r.kind === "myref") {
      const x = mine.find((m) => m.id === r.id); if (!x) return null;
      return { ...base, title: x.title, sub: "내 레퍼런스 · " + (x.memo || x.kind || ""), url: x.url || null, img: x.file && /\.(png|jpe?g)$/i.test(x.file) ? x.file : null, video: x.file && /\.(mp4|mov|webm)$/i.test(x.file) ? x.file : null, apply: null };
    }
    return null;
  }).filter(Boolean);
}

function chatRun(id, proj, message, shown) {   // shown: 채팅창에 대신 보여 줄 짧은 글 (긴 자동 요청용)
  const c = (chats[id] ||= { log: [], running: false, sid: null });
  c.log.push({ role: "user", text: shown || message });
  c.running = true;
  const cwd = proj && fs.existsSync(proj) ? proj : ROOT;
  const args = ["-p", message, "--output-format", "stream-json", "--verbose",
    "--append-system-prompt", SYS(proj),
    "--permission-mode", "acceptEdits",
    "--allowedTools", "Skill", "Bash(ego-browser:*)", "Read", "Edit", "Write", "Glob", "Grep", "Bash(python:*)", "Bash(python3:*)", "Bash(ffmpeg:*)", "Bash(ffprobe:*)", "Bash(node:*)", "Bash(npx:*)", "Bash(npm run:*)",   // Skill = 설치된 스킬 불러오기. Node 로 도는 스킬(Remotion·Three.js 렌더 등)용. npm install 은 빼 둠 (패키지 새로 받기는 사용자 확인 후)
    "--add-dir", SCRIPTS, "--add-dir", STUDIO, "--add-dir", SKILLS_DIR];
  if (c.sid) args.push("--resume", c.sid);
  // 데스크톱 앱 안에서 서버를 켰을 때 따라 들어오는 연결 설정은 빼고, 앱 엔진은 자기 로그인으로만 돌게 함
  const env = { ...process.env, PYTHONIOENCODING: "utf-8" };
  for (const k of Object.keys(env)) if (/^(ANTHROPIC_|CLAUDE_CODE_|CLAUDECODE$)/.test(k)) delete env[k];
  const p = spawn(CLAUDE, args, { cwd, windowsHide: true, stdio: ["pipe", "pipe", "pipe"], env });
  p.stdin.end();   // -p 모드는 입력을 기다리므로 바로 닫아 줌
  c.proc = p;
  setTimeout(() => { if (c.running) { killTree(p); cur.text += String.fromCharCode(10) + "⚠ 10분이 지나 멈췄어요."; } }, 600000);
  let buf = "";
  const cur = { role: "assistant", text: "" };
  c.log.push(cur);
  p.stdout.on("data", (d) => {
    buf += d.toString("utf8");
    let i;
    const NL = String.fromCharCode(10);
    while ((i = buf.indexOf(NL)) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      try {
        const ev = JSON.parse(line);
        if (ev.session_id) c.sid = ev.session_id;
        if (ev.type === "assistant") for (const b of ev.message?.content || []) {
          if (b.type === "text") cur.text += (cur.text ? NL : "") + b.text;
          if (b.type === "tool_use") cur.text += NL + `🔧 ${b.name}${b.input?.file_path ? " " + path.basename(b.input.file_path) : b.input?.command ? " " + String(b.input.command).slice(0, 70) : ""}`;
        }
        if (ev.type === "result") {   // 끝 신호 — 엔진이 안 꺼지고 남는 경우가 있어 여기서 마무리
          if (ev.is_error && !cur.text.includes(ev.result || "")) cur.text += NL + "⚠ " + (ev.result || "오류");
          if (/Not logged in|\/login/i.test(cur.text)) cur.login = true;
          c.running = false; saveChat(id); rebuildPreviewIfNeeded();
          setTimeout(() => killTree(p), 3000);
        }
      } catch {}
    }
  });
  p.stderr.on("data", (d) => (cur.err = (cur.err || "") + d.toString("utf8")));
  p.on("error", (e) => { cur.text += String.fromCharCode(10) + "⚠ Claude 엔진을 실행하지 못했어요: " + e.message; c.running = false; });
  p.on("close", () => {
    c.running = false; setTimeout(() => { saveChat(id); rebuildPreviewIfNeeded(); }, 0);
    if (/Not logged in|\/login/i.test(cur.text + (cur.err || ""))) cur.login = true;
    if (!cur.text.trim()) cur.text = "⚠ 답이 비었어요. " + (cur.err || "").slice(0, 300);
    // 위키는 자동으로 채우지 않음 — 마무리에서 사용자가 고른 것만 (사용자 요청 2026-11-30)
  });
}

// ── 📏 내 편집 규칙 (항상 적용) — 위키/규칙/편집규칙.json
const RULES_FILE = () => path.join(STUDIO, "위키", "규칙", "편집규칙.json");
function readRules() { try { return JSON.parse(fs.readFileSync(RULES_FILE(), "utf8")); } catch { return { rules: [] }; } }
const activeRules = () => Object.fromEntries((readRules().rules || []).filter((r) => r.on).map((r) => [r.id, r]));
function rulesText() {
  const on = (readRules().rules || []).filter((r) => r.on);
  return on.length ? `📏 사용자의 고정 편집 규칙 (항상 지켜, 어길 수밖에 없으면 이유를 한 줄로):\n${on.map((r) => `- ${r.text} — ${r.how || ""}`).join("\n")}` : "";
}

// ── 🖤 편집점 편집기 서버 (프로젝트마다 하나, 4317 부터 빈 번호)
const SF_TOOL = path.join(process.env.USERPROFILE || process.env.HOME || "", ".claude", "skills", "selfish-shortform-edit", "tools", "shortform-editor", "server.ts");
const sfEditors = {};
const sfAlive = (e) => e && (e.external || e.proc.exitCode === null);
// 이미 떠 있는 편집기(앱 서버를 다시 켜기 전에 열어 둔 것 등)가 있으면 그 주소를 그대로 씀
async function probeSf(port) {
  try { const r = await fetch(`http://127.0.0.1:${port}/api/info`, { signal: AbortSignal.timeout(700) }); return r.ok ? await r.json() : { busy: true }; }
  catch (e) { return e?.cause?.code === "ECONNREFUSED" ? null : { busy: true }; }
}
async function startSfEditor(name, d) {
  if (sfAlive(sfEditors[name])) return sfEditors[name];
  const want = path.resolve(d, "편집기");
  for (let port = 4317; port < 4340; port++) {
    if (Object.values(sfEditors).some((x) => sfAlive(x) && x.port === port)) continue;
    const info = await probeSf(port);
    if (info && info.project && path.resolve(info.project) === want) return (sfEditors[name] = { port, external: true });
    if (info) continue;   // 다른 게 쓰는 번호
    const proc = spawn(process.execPath, [SF_TOOL, "--project", want, "--port", String(port)], { windowsHide: true, stdio: "ignore" });
    sfEditors[name] = { proc, port };
    await new Promise((r) => setTimeout(r, 600));
    return sfEditors[name];
  }
  return null;
}
process.on("exit", () => { for (const e of Object.values(sfEditors)) try { e.proc?.kill(); } catch {} });

// ── 📖 나만의 위키: 숏폼스튜디오/위키 (git → 비공개 GitHub). 작업이 끝나면 20초 뒤 한 번에 정리·올리기
const WIKI = STUDIO + "/위키";
const wikiState = { running: false, last: "", log: "" };
let wikiTimer = null;
function runWiki(extra = []) {
  return new Promise((ok) => {
    if (wikiState.running) return ok({ code: -2, out: "", err: "이미 정리 중이에요" });
    wikiState.running = true;
    const p = spawn(PY, ["-X", "utf8", "talk/wiki_sync.py", ...extra], { cwd: SCRIPTS, env: { ...process.env, PYTHONIOENCODING: "utf-8" }, windowsHide: true });
    let out = "", err = "";
    p.stdout.on("data", (c) => (out += c)); p.stderr.on("data", (c) => (err += c));
    p.on("error", (e) => { wikiState.running = false; ok({ code: -1, out, err: e.message }); });
    p.on("close", (code) => { wikiState.running = false; wikiState.last = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " "); wikiState.log = (out + err).trim(); ok({ code, out, err }); });
  });
}
function scheduleWiki() { clearTimeout(wikiTimer); wikiTimer = setTimeout(() => runWiki(), 20000); }
// 최근 피드백 (앱 채팅에 매번 넣어서 반영)
function feedbackText() {
  try {
    const l = fs.readFileSync(path.join(WIKI, "피드백", "피드백.md"), "utf8").split(/\r?\n/).filter((x) => x.startsWith("- "));
    return l.length ? `사용자의 피드백 (꼭 반영, 같은 주제면 최근 것이 우선):\n${l.slice(-30).join("\n")}` : "";
  } catch { return ""; }
}

const MIME = { ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8", ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8" };

// ── 🧩 스킬 상세: 설치된 스킬 폴더를 훑어 설명(SKILL.md)·예시(영상·이미지·데모 HTML)·문서 목록을 만든다
const SKILLS_DIR = path.join(process.env.USERPROFILE || process.env.HOME || "", ".claude", "skills");
const SK_SKIP = new Set(["node_modules", ".git", "vendor", "_legacy", "_textures", "_fixtures", "sponsors", "public", "__pycache__", "dist", "build", ".cache"]);
const SK_VID = new Set([".mp4", ".webm", ".mov"]), SK_IMG = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);
function mdMeta(text) {
  const out = { title: "", desc: "" };
  let body = text;
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fm) {
    body = text.slice(fm[0].length);
    const lines = fm[1].split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^(name|title|description|一句话|summary)\s*:\s*(.*)$/i);
      if (!m) continue;
      let v = m[2];
      while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) v += " " + lines[++i].trim();   // 여러 줄 값
      v = v.replace(/^["'>|-]+\s*/, "").replace(/["']$/, "").trim();
      if (!v) continue;
      if (/^(name|title)$/i.test(m[1])) out.title ||= v; else out.desc ||= v;
    }
  }
  const h = body.match(/^#\s+(.+)$/m); if (h) out.title = h[1].replace(/[`*]/g, "").trim();
  if (!out.desc) {
    for (const raw of body.split(/\r?\n/)) {
      const l = raw.trim();
      if (!l || /^(#|\||```|---|<)/.test(l)) continue;
      out.desc = l.replace(/^[-*>]\s*/, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
      break;
    }
  }
  out.full = out.desc;
  out.desc = out.desc.slice(0, 220);
  return out;
}
function skillDetail(folder) {
  const base = fs.realpathSync(inside(SKILLS_DIR, folder));
  const files = [];
  const walk = (dir, rel, depth) => {
    if (depth > 6 || files.length > 4000) return;
    let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith(".")) continue;
      const r = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory()) { if (!SK_SKIP.has(e.name)) walk(path.join(dir, e.name), r, depth + 1); }
      else if (e.isFile()) files.push(r);
    }
  };
  walk(base, "", 0);
  const read = (r) => { try { return fs.readFileSync(path.join(base, r), "utf8"); } catch { return ""; } };
  const skillMd = read("SKILL.md");
  const meta = mdMeta(skillMd);
  const ext = (r) => path.extname(r).toLowerCase(), stem = (r) => path.basename(r, path.extname(r)), dirOf = (r) => r.includes("/") ? r.slice(0, r.lastIndexOf("/")) : "";
  const mdByStem = {}; const docs = [];
  for (const r of files) if (ext(r) === ".md") { (mdByStem[stem(r).toLowerCase()] ||= r); if (r !== "SKILL.md" && !/CHANGELOG|LICENSE|README_[A-Z]{2}/i.test(r)) docs.push(r); }
  // 예시 묶기: 같은 폴더의 CARD.md/README.md + 미리보기 영상 + 포스터 + index.html 을 한 장으로
  const groups = new Map();
  const isJunkImg = (r) => /(^|\/)(logo|icon|favicon|composer-icon|og-image|logo-mark|wechat|sponsor)[^/]*$/i.test(r) || /textures?\//i.test(r) || /(^|\/)scripts\/talk\/editor\//.test(r);
  for (const r of files) {
    const x = ext(r);
    const media = SK_VID.has(x) ? "video" : SK_IMG.has(x) ? "image" : x === ".html" ? "html" : null;
    if (!media || isJunkImg(r)) continue;
    if (media === "html" && /(^|\/)(index|library|showcase|viewer|eval_review)\.html$/i.test(r) && !files.some((f) => dirOf(f) === dirOf(r) && /CARD\.md$/i.test(f))) {
      if (!/(^|\/)index\.html$/i.test(r) || dirOf(r) === "") continue;
    }
    const d = dirOf(r);
    const cardDoc = files.find((f) => dirOf(f) === d && /(^|\/)CARD\.md$/i.test(f));
    const key = cardDoc ? d : d + "|" + stem(r).toLowerCase().replace(/[-_.](poster|preview|thumb|sheet|cover)$/, "");
    const g = groups.get(key) || { key, dir: d, doc: cardDoc || mdByStem[stem(r).toLowerCase()] || null };
    if (media === "video") g.video ||= r;
    else if (media === "image") { if (/poster|cover|thumb/i.test(stem(r)) || !g.image) g.image = r; if (/sheet/i.test(stem(r))) g.sheet = r; }
    else g.html ||= r;
    groups.set(key, g);
  }
  const examples = [];
  for (const g of groups.values()) {
    if (!g.video && !g.image && !g.html) continue;
    const m = g.doc ? mdMeta(read(g.doc)) : { title: "", desc: "" };
    const nm = g.doc && /CARD\.md$/i.test(g.doc) ? path.basename(g.dir) : stem(g.video || g.image || g.html);
    examples.push({ title: m.title || nm, name: nm, desc: m.desc, dir: g.dir, video: g.video, image: g.image, sheet: g.sheet, html: g.html, doc: g.doc });
  }
  // 숏폼 스튜디오 자체 예시 = 보관함(모션 부품·편집 스타일·7축 미리보기)
  if (folder === "shortform-studio") {
    const J = (f) => { try { return JSON.parse(fs.readFileSync(path.join(LIBDEF, f), "utf8")); } catch { return {}; } };
    const libUrl = (...p) => fs.existsSync(path.join(LIB, ...p)) ? "/lib/" + p.map(encodeURIComponent).join("/") : null;
    for (const [k, m] of Object.entries(J("motions.json"))) { const u = libUrl("모션", k + ".mp4"); if (u) examples.push({ title: m.name || k, name: k, desc: [m.when, m.script && "대본 표시: " + m.script].filter(Boolean).join(" · "), dir: "모션 부품", videoUrl: u }); }
    for (const [k, r] of Object.entries(J("recipes.json"))) { const u = libUrl("스타일", k + ".mp4"); if (u) examples.push({ title: r.name || k, name: k, desc: r.desc || "", dir: "편집 스타일", videoUrl: u, refs: r.ref }); }
    for (const [ax, a] of Object.entries(J("axes.json"))) for (const [k, o] of Object.entries(a.options || {})) {
      const v = libUrl("축", `${ax}_${k}.mp4`), im = libUrl("축", `${ax}_${k}.png`);
      if (v || im) examples.push({ title: o.name || k, name: k, desc: o.desc || "", dir: `7축 · ${a.icon || ""} ${ax}`, videoUrl: v, imageUrl: im, refs: o.ref });
    }
  }
  const score = (e) => (e.video || e.videoUrl ? 0 : e.image || e.imageUrl ? 1 : 2);
  if (folder !== "shortform-studio") examples.sort((a, b) => score(a) - score(b) || a.dir.localeCompare(b.dir) || a.name.localeCompare(b.name));
  for (const e of examples) if (/^\d+[-_]/.test(e.title) || (e.title === e.name && /[-_]/.test(e.title))) e.title = e.title.replace(/^\d+[-_]/, "").replace(/[-_]+/g, " ");
  const audio = files.filter((r) => [".mp3", ".wav"].includes(ext(r))).slice(0, 30);
  return { folder, name: meta.title || folder, description: meta.full, skillMd, fileCount: files.length, examples: examples.slice(0, 160), exampleTotal: examples.length, docs: docs.slice(0, 80), audio };
}
const jobs = {};

const inside = (base, ...p) => {
  const f = path.resolve(base, ...p);
  if (!f.startsWith(path.resolve(base))) throw new Error("bad path");
  return f;
};
const send = (res, code, body, type = "application/json; charset=utf-8") => {
  res.writeHead(code, { "content-type": type, "cache-control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
const readBody = (req) => new Promise((ok) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => ok(b)); });
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

function serveFile(req, res, file) {
  if (!fs.existsSync(file)) return send(res, 404, { error: "없음" });
  const stat = fs.statSync(file);
  const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
  const range = req.headers.range;
  if (range) {
    const [s, e] = range.replace("bytes=", "").split("-");
    const start = parseInt(s, 10), end = e ? parseInt(e, 10) : Math.min(start + 4 * 1024 * 1024, stat.size - 1);
    res.writeHead(206, { "content-type": type, "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${stat.size}`, "content-length": end - start + 1 });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { "content-type": type, "content-length": stat.size, "accept-ranges": "bytes", "cache-control": "no-store" });
    fs.createReadStream(file).pipe(res);
  }
}

// 여러 명령을 차례로 실행 (앞 단계가 실패하면 멈춤)
function runJob(key, steps, onDone) {
  const j = (jobs[key] = { log: "", running: true, code: null });
  const next = (i) => {
    if (i >= steps.length) { j.running = false; j.code = 0; j.log += "\n[모두 끝]\n"; if (onDone) onDone(); return; }
    const [cmd, args] = steps[i];
    j.log += `\n▶ ${path.basename(args[args[0] === "-X" ? 2 : 0] || cmd)}\n`;
    const p = spawn(cmd, args, { cwd: SCRIPTS, env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
    p.stdout.on("data", (d) => (j.log += d.toString("utf8")));
    p.stderr.on("data", (d) => (j.log += d.toString("utf8").replace(/\r/g, "\n").split("\n").filter((l) => !/%\|/.test(l)).join("\n")));
    p.on("close", (c) => { if (c !== 0) { j.running = false; j.code = c; j.log += `\n[멈춤 · 코드 ${c}]\n`; } else next(i + 1); });
  };
  next(0);
}
const py = (script, ...args) => [PY, ["-X", "utf8", script, ...args]];

const SCRIPT_TEMPLATE = (title) => `# ${title}
테마: info-yellow
상단제목: 여기에 *핵심* 한 줄
강조: 키워드1, 키워드2
BGM: bgm_귀여운로파이.mp3
얼굴: 0.5 0.28
---
[훅 zoom=1.22] {hook 결론 한 줄/크게 | 작은 태그} 첫 문장은 결론이나 역발상으로 시작해요.
[문제 zoom] {versus 안 하면|이런 문제|하면|저런 문제} 시청자가 겪는 고민을 말해요.
[전환 flash] {card 해결책 이름|한 줄 설명|💡 riser} 그래서 이걸 만들었어요.
[핵심] {list 핵심 3가지} 첫째 {item 첫째} 이것, 둘째 {item 둘째} 저것, 셋째 {item 셋째} 그것이에요.
[반전 flash zoom=1.25] {keyword 의외였던 건 riser} 의외였던 건 이거였어요.
[질문 zoom] {keyword 여러분은?} 여러분은 어떠세요?
[마무리 whip] {cta 댓글 남기면/자료 보내드려요 | 저장해 두세요} 댓글 남겨 주시면 자료 보내드릴게요.
`;

http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://x");
    const parts = u.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    if (u.pathname === "/") return serveFile(req, res, path.join(HERE, "index.html"));
    if (u.pathname === "/preview.js") return serveFile(req, res, path.join(HERE, "preview.js"));   // 실시간 미리보기 (workflowB_remotion: npm run preview:build)

    if (parts[0] === "api" && parts[1] === "projects") {
      const list = fs.readdirSync(ROOT).filter((n) => ["plan.json", "script.md", "project.json"].some((f) => fs.existsSync(path.join(ROOT, n, f)))).sort().reverse();
      return send(res, 200, list);
    }
    if (parts[0] === "api" && parts[1] === "bgm") return send(res, 200, fs.readdirSync(SOUND).filter((n) => /^bgm.*\.(mp3|wav)$/i.test(n)));

    // ── 채팅 (말로 편집)
    if (parts[0] === "api" && parts[1] === "chat") {
      if (parts[2] === "send") {
        const b = JSON.parse(await readBody(req));
        const proj = b.project ? inside(ROOT, b.project) : null;
        const id = b.project || "_home";
        if (chats[id]?.running) return send(res, 409, { error: "아직 답하는 중이에요" });
        chatRun(id, proj, b.message);
        return send(res, 200, { ok: true, id });
      }
      if (parts[2] === "log") { const c = chats[u.searchParams.get("id") || "_home"]; return send(res, 200, c ? { log: c.log, running: c.running } : { log: [], running: false }); }
      if (parts[2] === "reset") { const rid = u.searchParams.get("id") || "_home"; delete chats[rid]; try { fs.rmSync(chatFile(rid), { force: true }); } catch {} return send(res, 200, { ok: true }); }
      if (parts[2] === "stop") {   // ⏹ 멈추기: 지금 답하던 Claude 를 끔 (고치던 파일은 거기까지 저장된 상태로 남음)
        const sid_ = u.searchParams.get("id") || "_home", c = chats[sid_];
        if (!c?.running) return send(res, 200, { ok: true, was: false });
        killTree(c.proc); c.running = false;
        const last = c.log[c.log.length - 1];
        if (last?.role === "assistant") last.text += String.fromCharCode(10) + "⏹ 여기서 멈췄어요. (그때까지 고친 내용은 남아 있어요 — 이어서 하려면 다시 말해 주세요)";
        saveChat(sid_);
        return send(res, 200, { ok: true, was: true });
      }
      if (parts[2] === "engine") return send(res, 200, { path: CLAUDE });
    }

    // ── 보관함 (모션·스타일 예시 영상 + 레퍼런스)
    if (parts[0] === "api" && parts[1] === "library") {
      const motions = JSON.parse(fs.readFileSync(path.join(LIBDEF, "motions.json"), "utf8"));
      const recipes = JSON.parse(fs.readFileSync(path.join(LIBDEF, "recipes.json"), "utf8"));
      for (const k in motions) motions[k].video = fs.existsSync(path.join(LIB, "모션", k + ".mp4")) ? `/lib/모션/${k}.mp4` : null;
      for (const k in recipes) recipes[k].video = fs.existsSync(path.join(LIB, "스타일", k + ".mp4")) ? `/lib/스타일/${k}.mp4` : null;
      return send(res, 200, { motions, recipes });
    }
    if (parts[0] === "lib") return serveFile(req, res, inside(LIB, ...parts.slice(1)));
    if (parts[0] === "sound") return serveFile(req, res, inside(SOUND, ...parts.slice(1)));
    if (parts[0] === "trends") return serveFile(req, res, path.join(HERE, "trends.html"));
    if (parts[0] === "skill" && parts[1]) return serveFile(req, res, path.join(HERE, "skill.html"));
    if (parts[0] === "api" && parts[1] === "rules") {
      if (req.method === "GET") return send(res, 200, readRules());
      if (req.method === "POST") {
        const b = JSON.parse((await readBody(req)) || "{}");
        const data = readRules();
        if (b.id && typeof b.on === "boolean") { const r = data.rules.find((x) => x.id === b.id); if (r) r.on = b.on; }
        if (b.add && String(b.add).trim()) data.rules.push({ id: "my" + Date.now().toString(36), on: true, text: String(b.add).trim(), how: "AI 초안·추천·점검이 따름 (내가 추가한 규칙)" });
        if (b.remove) data.rules = data.rules.filter((x) => !(x.id === b.remove && x.id.startsWith("my")));
        fs.mkdirSync(path.dirname(RULES_FILE()), { recursive: true });
        fs.writeFileSync(RULES_FILE(), JSON.stringify(data, null, 1), "utf8");
        await new Promise((ok) => { const q = spawn(PY, ["-X", "utf8", "talk/rules.py"], { cwd: SCRIPTS, windowsHide: true }); q.on("close", ok); q.on("error", ok); });
        runWiki();
        return send(res, 200, data);
      }
    }
    // 📖 나만의 위키: 목록·검색 / 문서 / 파일(썸네일) / 지금 정리 / 피드백 남기기
    if (parts[0] === "api" && parts[1] === "wiki") {
      if (!parts[2] && req.method === "GET") {
        let pages = []; try { pages = JSON.parse(fs.readFileSync(path.join(WIKI, "wiki.json"), "utf8")); } catch {}
        let fb = 0; try { fb = fs.readFileSync(path.join(WIKI, "피드백", "피드백.md"), "utf8").split(/\r?\n/).filter((x) => x.startsWith("- ")).length; } catch {}
        let repo = ""; try { repo = (fs.readFileSync(path.join(WIKI, ".git", "config"), "utf8").match(/url = (https:\/\/github\.com\/[^\s]+?)(\.git)?\s/) || [])[1] || ""; } catch {}
        return send(res, 200, { pages: pages.map(({ path: p, title, text }) => ({ path: p, title, text })), feedback: fb, repo, running: wikiState.running, last: wikiState.last });
      }
      if (parts[2] === "file") return serveFile(req, res, inside(WIKI, ...parts.slice(3)));
      if (parts[2] === "sync" && req.method === "POST") { const r = await runWiki(); return send(res, r.code === 0 ? 200 : 500, { ok: r.code === 0, log: (r.out + r.err).trim().slice(-600) }); }
      if (parts[2] === "feedback" && req.method === "POST") {
        const b = JSON.parse((await readBody(req)) || "{}");
        const text = String(b.text || "").trim();
        if (!text) return send(res, 400, { error: "피드백 내용을 적어 주세요" });
        const r = await runWiki(["--feedback", text, ...(b.project ? ["--project", String(b.project)] : []), ...(b.tag ? ["--tag", String(b.tag)] : [])]);
        return send(res, r.code === 0 ? 200 : 500, { ok: r.code === 0, log: (r.out + r.err).trim().slice(-400) });
      }
    }
    // 스킬 상세 정보 · 스킬 폴더 안 파일 (예시 영상·이미지·데모 HTML·문서)
    if (parts[0] === "api" && parts[1] === "skills" && parts[2] && ["detail", "file"].includes(parts[3])) {
      const folder = path.basename(parts[2]);
      if (!fs.existsSync(path.join(SKILLS_DIR, folder))) return send(res, 404, { error: "설치된 스킬이 아니에요" });
      if (parts[3] === "detail") {
        try { return send(res, 200, skillDetail(folder)); }
        catch (e) { return send(res, 500, { error: "스킬을 읽지 못했어요 — " + e.message }); }
      }
      const base = fs.realpathSync(path.join(SKILLS_DIR, folder));
      return serveFile(req, res, inside(base, ...parts.slice(4)));
    }

    // ── 7축 보관함 (기획·컷·자막·모션·디자인·효과음·음악)
    if (parts[0] === "api" && parts[1] === "axes" && parts[2] === "hide" && req.method === "POST") {
      const b = JSON.parse((await readBody(req)) || "{}");
      const hid = readLibJson("축숨김.json", {});
      const set = new Set(hid[b.axis] || []);
      if (b.hidden === false) set.delete(b.key); else set.add(b.key);
      hid[b.axis] = [...set];
      fs.writeFileSync(path.join(LIB, "축숨김.json"), JSON.stringify(hid, null, 1), "utf8");
      return send(res, 200, { ok: true });
    }
    if (parts[0] === "api" && parts[1] === "axes" && parts[2] === "research" && req.method === "POST") {
      const b = JSON.parse((await readBody(req)) || "{}");
      const axes = loadAxes();
      if (!axes[b.axis]) return send(res, 400, { error: "없는 항목이에요" });
      const id = b.project && fs.existsSync(path.join(ROOT, b.project)) ? b.project : "_home";
      if (chats[id]?.running) return send(res, 409, { error: "Claude가 아직 답하는 중이에요. 끝나면 다시 눌러 주세요." });
      const proj = id === "_home" ? ROOT : path.join(ROOT, id);
      chatRun(id, proj, AX_RESEARCH(b.axis, axes[b.axis], String(b.query || "").trim()), `🔎 [${b.axis}] 레퍼런스 리서치${b.query ? ": " + b.query : ""}`);
      return send(res, 200, { ok: true, chatId: id });
    }
    if (parts[0] === "api" && parts[1] === "axes") {
      const axes = loadAxes();
      for (const [ax, a] of Object.entries(axes)) for (const [k, o] of Object.entries(a.options)) {
        for (const ext of ["mp4", "png"]) {
          const f = path.join(LIB, "축", `${ax}_${k}.${ext}`);
          if (fs.existsSync(f)) o.preview = `/lib/축/${ax}_${k}.${ext}`;
        }
        if (!o.preview && o.example) o.preview = o.example;   // 기획·모션은 TOP10 실제 릴스 장면을 예시로
        if (o.audio && !fs.existsSync(path.join(o.audio.startsWith("/sound/") ? SOUND : LIB, ...o.audio.split("/").slice(2)))) delete o.audio;
      }
      return send(res, 200, axes);
    }

    // ── 🔥 TOP10 분석 데이터
    if (parts[0] === "api" && parts[1] === "trends") {
      const f = path.join(LIB, "trends.json");
      return send(res, 200, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : { updated: null, items: [] });
    }

    // ── 내 레퍼런스 (보관함/refs.json + 보관함/레퍼런스/ 예시 영상)
    if (parts[0] === "api" && parts[1] === "refs") {
      const RF = path.join(LIB, "refs.json");
      const load = () => (fs.existsSync(RF) ? JSON.parse(fs.readFileSync(RF, "utf8")) : []);
      const store = (l) => { fs.mkdirSync(LIB, { recursive: true }); fs.writeFileSync(RF, JSON.stringify(l, null, 1), "utf8"); };
      if (req.method === "GET") return send(res, 200, load());
      if (parts[2] === "upload") {   // 예시 영상/이미지 파일 올리기 (본문 = 파일 그대로)
        const name = path.basename(decodeURIComponent(req.headers["x-name"] || "ref.mp4")).replace(/[\\/:*?"<>|]/g, "_");
        if (!/\.(mp4|mov|webm|m4v|jpg|jpeg|png|gif)$/i.test(name)) return send(res, 400, { error: "영상(mp4·mov·webm)이나 이미지만 올릴 수 있어요" });
        const dir = path.join(LIB, "레퍼런스"); fs.mkdirSync(dir, { recursive: true });
        const fname = `${Date.now()}_${name}`;
        const ws = fs.createWriteStream(path.join(dir, fname));
        req.pipe(ws);
        ws.on("finish", () => send(res, 200, { file: `/lib/레퍼런스/${fname}` }));
        ws.on("error", (e) => send(res, 500, { error: String(e) }));
        return;
      }
      if (req.method === "POST") {
        const b = JSON.parse(await readBody(req));
        if (!b.title && !b.url && !b.file) return send(res, 400, { error: "제목·링크·파일 중 하나는 있어야 해요" });
        const l = load();
        const item = { id: Date.now().toString(36), title: b.title || b.url || "레퍼런스", url: b.url || "", kind: b.kind || "전체", memo: b.memo || "", file: b.file || "", added: today() };
        l.unshift(item); store(l);
        return send(res, 200, item);
      }
      if (req.method === "DELETE" && parts[2]) {
        const l = load(), it = l.find((x) => x.id === parts[2]);
        if (it?.file) { try { fs.unlinkSync(inside(LIB, ...decodeURIComponent(it.file).replace(/^\/lib\//, "").split("/"))); } catch {} }
        store(l.filter((x) => x.id !== parts[2]));
        return send(res, 200, { ok: true });
      }
    }

    // ── 1. 아바타
    if (parts[0] === "api" && parts[1] === "avatars") {
      if (!fs.existsSync(CHAR)) fs.mkdirSync(CHAR, { recursive: true });
      if (req.method === "GET" && !parts[2]) {
        const list = fs.readdirSync(CHAR).map((n) => {
          const f = path.join(CHAR, n, "avatar.json");
          return { name: n, cfg: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null, clip: fs.existsSync(path.join(CHAR, n, "학습영상.mp4")) };
        });
        return send(res, 200, list);
      }
      const d = inside(CHAR, parts[2]);
      if (parts[3] === "save") {
        fs.mkdirSync(d, { recursive: true });
        fs.writeFileSync(path.join(d, "avatar.json"), JSON.stringify(JSON.parse(await readBody(req)), null, 1), "utf8");
        return send(res, 200, { ok: true });
      }
      if (parts[3] === "clip") { // 학습용 클립: 원본에서 구간을 잘라 세로·음성 정리
        const b = JSON.parse(await readBody(req));
        fs.mkdirSync(d, { recursive: true });
        runJob("avatar:" + parts[2], [["ffmpeg", ["-v", "error", "-y", "-ss", String(b.from), "-to", String(b.to), "-i", b.video,
          "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30", "-c:v", "libx264", "-crf", "17",
          "-af", "highpass=f=80,afftdn=nf=-25,loudnorm=I=-14:TP=-1.5", "-c:a", "aac", "-b:a", "192k", path.join(d, "학습영상.mp4")]]]);
        return send(res, 200, { ok: true });
      }
      if (parts[3] === "job") return send(res, 200, jobs["avatar:" + parts[2]] || { log: "", running: false });
      if (parts[3] === "file") return serveFile(req, res, inside(d, ...parts.slice(4)));
    }

    // ── 🧩 스킬 설치함: .skill(zip) 살펴보기 → 설치(~/.claude/skills) / 제거(휴지통으로)
    if (parts[0] === "api" && parts[1] === "skills") {
      const SKILL_SRC = [path.dirname(STUDIO), path.join(STUDIO, "스킬")];   // 영상스터디 폴더 + 올린 스킬
      // python 이 안 잡히는 환경(윈도우 스토어 가짜 python 등)이면 py 런처로 한 번 더
      const runOnce = (exe, args) => new Promise((ok) => {
        let out = "", err = "", done = false;
        const fin = (r) => { if (!done) { done = true; ok(r); } };
        const p = spawn(exe, ["-X", "utf8", "talk/skill_tool.py", ...args], { cwd: SCRIPTS, env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
        p.on("error", (e) => fin({ code: -1, out, err: `${exe} 실행 실패: ${e.message}` }));
        p.stdout.on("data", (c) => (out += c)); p.stderr.on("data", (c) => (err += c));
        p.on("close", (code) => fin({ code, out, err: err.trim() || (code ? `${exe} 종료 코드 ${code}` : "") }));
      });
      const runPy = async (args) => {
        const r = await runOnce(PY, args);
        if (r.code === 0 || process.platform !== "win32") return r;
        const r2 = await runOnce("py", args);
        return r2.code === 0 ? r2 : r;
      };
      if (!parts[2] && req.method === "GET") {
        const r = await runPy(["list", ...SKILL_SRC]);
        if (r.code !== 0) console.error("[skills] list 실패:", r.err);
        return r.code === 0 ? send(res, 200, r.out) : send(res, 500, { error: "스킬 목록을 못 읽었어요 — " + r.err.split(String.fromCharCode(10)).pop() });
      }
      if (parts[2] === "upload" && req.method === "POST") {
        const nm = path.basename(decodeURIComponent(req.headers["x-name"] || ""));
        if (!/\.skill$/i.test(nm)) return send(res, 400, { error: ".skill 파일만 올릴 수 있어요" });
        fs.mkdirSync(SKILL_SRC[1], { recursive: true });
        await new Promise((ok, bad) => { const w = fs.createWriteStream(path.join(SKILL_SRC[1], nm)); req.pipe(w); w.on("finish", ok); w.on("error", bad); });
        return send(res, 200, { ok: true });
      }
      if (parts[2] === "install" && req.method === "POST") {
        const b = JSON.parse(await readBody(req));
        const f = path.resolve(b.file || "");
        if (!SKILL_SRC.some((d) => path.dirname(f) === path.resolve(d)) || !/\.skill$/i.test(f)) return send(res, 400, { error: "목록에 있는 스킬 파일만 설치할 수 있어요" });
        const r = await runPy(["install", f, ...(b.overwrite ? ["--overwrite"] : [])]);
        return r.code === 0 ? send(res, 200, JSON.parse(r.out)) : send(res, 400, { error: r.err.trim().split(String.fromCharCode(10)).pop() });
      }
      if (parts[2] === "remove" && req.method === "POST") {
        const b = JSON.parse(await readBody(req));
        const SK = path.join(process.env.USERPROFILE || "", ".claude", "skills");
        const folder = path.basename(b.folder || "");
        if (!folder || ["shortform-studio", "ego-browser", "synced"].includes(folder)) return send(res, 400, { error: "앱이 쓰는 스킬이라 여기서 지울 수 없어요" });
        const d = path.join(SK, folder);
        if (!fs.existsSync(d)) return send(res, 404, { error: "설치돼 있지 않아요" });
        const trash = path.join(STUDIO, "휴지통"); fs.mkdirSync(trash, { recursive: true });
        const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, "");
        fs.renameSync(d, path.join(trash, `스킬_${folder}__지운시각${stamp}`));
        return send(res, 200, { ok: true });
      }
    }

    // ── 홈: 영상 넣기 → 편집용 변환·받아쓰기(prep_talk) → Claude 내용 분석(분석.md). 영상을 만들거나 렌더하지는 않음
    if (parts[0] === "api" && parts[1] === "upload-video" && req.method === "POST") {
      const orig = decodeURIComponent(req.headers["x-name"] || "video.mp4");
      const title = (decodeURIComponent(req.headers["x-title"] || "") || path.parse(orig).name).replace(/[\\/:*?"<>|]/g, "").trim() || "새영상";
      const memo = decodeURIComponent(req.headers["x-memo"] || "");
      const model = req.headers["x-model"] === "base" ? "base" : "small";
      let name = `${today()}_${title}`, n = 2;
      while (fs.existsSync(path.join(ROOT, name))) name = `${today()}_${title}-${n++}`;
      const d = inside(ROOT, name);
      fs.mkdirSync(d, { recursive: true });
      const ext = (path.extname(orig) || ".mp4").toLowerCase();
      const file = path.join(d, "원본" + ext);
      await new Promise((ok, bad) => { const w = fs.createWriteStream(file); req.pipe(w); w.on("finish", ok); w.on("error", bad); });
      fs.writeFileSync(path.join(d, "project.json"), JSON.stringify({ mode: "video", avatar: null, original: orig, memo, created: new Date().toISOString() }, null, 1), "utf8");
      runJob(name, [py("talk/prep_talk.py", file, name, "--dir", d, "--model", model)], () => { writeRefCandidates(d); chatRun(name, d, ANALYZE(memo), "🎬 이 영상 내용 분석해 줘" + (memo ? ` (특히: ${memo})` : "")); });
      return send(res, 200, { name });
    }
    // ── 프로젝트 지우기 = 휴지통 폴더로 옮기기 (되살릴 수 있게)
    if (parts[0] === "api" && parts[1] === "p" && parts[3] === undefined && req.method === "DELETE") {
      const name = parts[2], d = inside(ROOT, name);
      if (!fs.existsSync(d)) return send(res, 404, { error: "없는 프로젝트예요" });
      if (jobs[name]?.running || chats[name]?.running) return send(res, 409, { error: "아직 작업 중이에요. 끝난 뒤에 지워 주세요." });
      const trash = path.join(STUDIO, "휴지통"); fs.mkdirSync(trash, { recursive: true });
      const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19).replace(/[-:T]/g, "");
      killTree(chats[name]?.proc);
      const dest = path.join(trash, `${name}__지운시각${stamp}`);
      for (let i = 0; ; i++) {   // 끈 프로그램이 폴더를 놓을 때까지 잠깐 기다리며 다시 시도
        try { fs.renameSync(d, dest); break; }
        catch (e) { if (e.code !== "EPERM" && e.code !== "EBUSY" || i >= 8) return send(res, 409, { error: "다른 프로그램이 이 폴더를 쓰고 있어서 못 옮겼어요. 그 폴더를 연 탐색기 창이나 영상 플레이어를 닫고 다시 눌러 주세요." }); await new Promise((ok) => setTimeout(ok, 500)); }
      }
      delete jobs[name]; delete chats[name];
      return send(res, 200, { ok: true, trash: `숏폼스튜디오/휴지통/${name}__지운시각${stamp}` });
    }
    // ── 홈 목록: 프로젝트별 상태
    if (parts[0] === "api" && parts[1] === "overview") {
      const list = fs.readdirSync(ROOT).filter((n) => fs.statSync(path.join(ROOT, n)).isDirectory()).sort().reverse().map((n) => {
        const d = path.join(ROOT, n), has = (f) => fs.existsSync(path.join(d, f));
        const meta = has("project.json") ? JSON.parse(fs.readFileSync(path.join(d, "project.json"), "utf8")) : {};
        return { name: n, mode: meta.mode || null, analyzed: has("분석.md"), transcribed: has("whisper.json"), edited: has("talk.json"), working: !!(jobs[n]?.running || chats[n]?.running) };
      });
      return send(res, 200, list);
    }
    if (parts[0] === "api" && parts[1] === "p" && parts[3] === "analyze" && req.method === "POST") {
      const name = parts[2], d = inside(ROOT, name);
      const b = JSON.parse((await readBody(req)) || "{}");
      if (!fs.existsSync(path.join(d, "whisper.json"))) return send(res, 400, { error: "아직 받아쓰기가 없어요. 영상 준비가 끝난 뒤에 분석할 수 있어요." });
      if (chats[name]?.running) return send(res, 409, { error: "Claude가 아직 답하는 중이에요" });
      writeRefCandidates(d);
      chatRun(name, d, ANALYZE(b.memo || ""), "🎬 다시 분석해 줘" + (b.memo ? ` (특히: ${b.memo})` : ""));
      return send(res, 200, { ok: true });
    }

    // ── 2. 새 프로젝트
    if (parts[0] === "api" && parts[1] === "new") {
      const b = JSON.parse(await readBody(req));
      const title = String(b.name || "").replace(/[\\/:*?"<>|]/g, "").trim();
      if (!title) return send(res, 400, { error: "제목을 적어 주세요" });
      let name = `${today()}_${title}`, n = 2;   // 날짜는 자동, 같은 날 같은 제목이면 -2, -3 …
      while (fs.existsSync(path.join(ROOT, name))) name = `${today()}_${title}-${n++}`;
      const d = inside(ROOT, name);
      fs.mkdirSync(d, { recursive: true });
      if (!fs.existsSync(path.join(d, "script.md"))) fs.writeFileSync(path.join(d, "script.md"), SCRIPT_TEMPLATE(b.name), "utf8");
      fs.writeFileSync(path.join(d, "project.json"), JSON.stringify({ mode: b.mode || "avatar", avatar: b.avatar || null, pack: b.pack || null, ref: b.ref || null }, null, 1), "utf8");
      return send(res, 200, { name });
    }

    if (parts[0] === "api" && parts[1] === "p") {
      const name = parts[2], d = inside(ROOT, name), what = parts[3];
      const meta = fs.existsSync(path.join(d, "project.json")) ? JSON.parse(fs.readFileSync(path.join(d, "project.json"), "utf8")) : {};
      if (what === "info") return send(res, 200, { ...meta, has: Object.fromEntries(["script.md", "src.mp4", "avatar_raw.mp4", "whisper.json", "plan.json", "talk.json", "분석.md", "contact.jpg", "인터뷰.json", "기획추천.md", "자료계획.json", "맡기기결과.md", "plan.맡기기전.json", "촬영가이드.md", "점검.md"].map((f) => [f, fs.existsSync(path.join(d, f))])) });
      // 기획 인터뷰: 읽기·저장 / 말로 인터뷰 시작 / 인터뷰 + 레퍼런스 + 스킬 + 분석으로 추천 받기
      if (what === "draft") {   // 💾 임시저장: 화면에 적어 둔 칸들
        const f = path.join(d, "임시저장.json");
        if (req.method === "POST") { fs.writeFileSync(f, await readBody(req), "utf8"); return send(res, 200, { ok: true }); }
        try { return send(res, 200, JSON.parse(fs.readFileSync(f, "utf8"))); } catch { return send(res, 200, {}); }
      }
      const ivFile = path.join(d, "인터뷰.json");
      const readIv = () => { try { return JSON.parse(fs.readFileSync(ivFile, "utf8")); } catch { return {}; } };
      if (what === "interview" && req.method === "GET") return send(res, 200, readIv());
      if (what === "interview" && req.method === "POST") {
        const b = JSON.parse((await readBody(req)) || "{}");
        fs.writeFileSync(ivFile, JSON.stringify({ ...readIv(), ...b }, null, 1), "utf8");
        return send(res, 200, { ok: true });
      }
      // ② 촬영 가이드 · ③ AI 초안 · ④ Claude 종합 점검 (모두 앱 채팅으로 진행)
      if (["shoot-guide", "ai-draft", "qa"].includes(what) && req.method === "POST") {
        if (chats[name]?.running) return send(res, 409, { error: "Claude가 아직 답하는 중이에요. 끝나면 다시 눌러 주세요." });
        const iv = ivText(readIv());
        if (what === "ai-draft" && fs.existsSync(path.join(d, "plan.json"))) fs.copyFileSync(path.join(d, "plan.json"), path.join(d, "plan.json.bak"));
        const P_ = { "shoot-guide": [SHOOT_GUIDE(iv), "📋 촬영 가이드 만들어 줘"], "ai-draft": [AI_DRAFT(iv), "🤖 편집 초안 만들어 줘"], qa: [QA_ALL(), "🧑‍⚖️ 종합 점검해 줘"] }[what];
        chatRun(name, d, P_[0], P_[1]);
        return send(res, 200, { ok: true });
      }
      // ④ 터지는 영상 체크 (숫자로 바로 보는 것들)
      if (what === "check" && req.method === "GET") return send(res, 200, viralCheck(d));
      // 🖤 편집점 편집기 (selfish-shortform-edit 의 나만의 숏폼 편집기): 편집안 보내기 → 편집기 켜기 → 주소
      if (what === "sfeditor") {
        const comp = path.join(d, "편집기", "video", "main");
        const st = () => {
          const e = sfEditors[name];
          const renders = (() => { try { return fs.readdirSync(path.join(d, "편집기", "renders")).filter((f) => f.endsWith(".mp4")).sort().reverse(); } catch { return []; } })();
          let imported = null; try { imported = JSON.parse(fs.readFileSync(path.join(d, "plan.json"), "utf8")).editorImport?.from || null; } catch {}
          return { exists: fs.existsSync(path.join(comp, "edit.json")), running: sfAlive(e), url: sfAlive(e) ? `http://localhost:${e.port}` : null, preparing: !!jobs[name]?.running, renders, imported, log: jobs[name]?.log?.slice(-700) || "" };
        };
        if (req.method === "GET") return send(res, 200, st());
        if (req.method === "POST" && parts[4] === "import") {   // 편집기 → 스튜디오 (off: 가져온 편집 끄기)
          const b = JSON.parse((await readBody(req)) || "{}");
          if (jobs[name]?.running) return send(res, 409, { error: "다른 작업이 진행 중이에요. 잠깐만요." });
          runJob(name, [[PY, ["-X", "utf8", "talk/from_shortform_editor.py", d, ...(b.off ? ["--off"] : [])]], [PY, ["-X", "utf8", "talk/build_talk.py", d]]]);
          return send(res, 200, { ok: true });
        }
        if (req.method === "POST") {
          const b = JSON.parse((await readBody(req)) || "{}");
          if (!fs.existsSync(path.join(d, "talk.json"))) return send(res, 400, { error: "아직 편집안(talk.json)이 없어요. 직접편집에서 한 번 저장(빌드)한 뒤 열어 주세요." });
          if (jobs[name]?.running) return send(res, 409, { error: "준비 중이에요. 잠깐만요." });
          const need = b.refresh || !fs.existsSync(path.join(comp, "edit.json"));
          if (need) { runJob(name, [[PY, ["-X", "utf8", "talk/to_shortform_editor.py", d, ...(b.refresh ? ["--refresh"] : [])]]], () => startSfEditor(name, d)); return send(res, 200, { ...st(), preparing: true }); }
          await startSfEditor(name, d);
          return send(res, 200, st());
        }
      }
      // 📖 마무리: 이 영상을 위키에 담기 (전 과정 / 고른 항목만) · 빼기
      if (what === "wiki") {
        const savedFile = path.join(WIKI, "영상목록.json");
        const saved = (() => { try { return JSON.parse(fs.readFileSync(savedFile, "utf8")); } catch { return {}; } })();
        if (req.method === "GET") return send(res, 200, { saved: saved[name] || null, running: wikiState.running });
        if (req.method === "POST") {
          const b = JSON.parse((await readBody(req)) || "{}");
          const parts = b.parts === "all" ? "all" : (b.parts || []).filter((x) => /^[a-z]+$/.test(x)).join(",");
          if (!parts) return send(res, 400, { error: "담을 항목을 하나 이상 골라 주세요" });
          const r = await runWiki(["--save-project", name, "--parts", parts]);
          return send(res, r.code === 0 ? 200 : 500, { ok: r.code === 0, log: (r.out + r.err).trim().slice(-500) });
        }
        if (req.method === "DELETE") { const r = await runWiki(["--remove-project", name]); return send(res, r.code === 0 ? 200 : 500, { ok: r.code === 0, log: (r.out + r.err).trim().slice(-300) }); }
      }
      if ((what === "interview-chat" || what === "recommend") && req.method === "POST") {
        if (chats[name]?.running) return send(res, 409, { error: "Claude가 아직 답하는 중이에요. 끝나면 다시 눌러 주세요." });
        const iv = ivText(readIv());
        if (what === "interview-chat") { chatRun(name, d, INTERVIEW(iv), "🎤 기획 인터뷰 시작해 줘"); return send(res, 200, { ok: true }); }
        if (!iv) return send(res, 400, { error: "인터뷰에서 정한 게 아직 없어요. 가치·소구 포인트·분위기를 먼저 정해 주세요." });
        writeRefCandidates(d);
        chatRun(name, d, RECOMMEND(iv), "✨ 인터뷰 내용으로 기획 추천 받기");
        return send(res, 200, { ok: true });
      }

      // 🤖 다 맡기기 (reco = 추천까지 / apply = 편집안 적용까지 / preview = 미리보기 영상까지) + 되돌리기
      if (what === "auto" && req.method === "POST") {
        if (chats[name]?.running) return send(res, 409, { error: "Claude가 아직 답하는 중이에요. 끝나면 다시 눌러 주세요." });
        const b = JSON.parse((await readBody(req)) || "{}");
        const level = ["reco", "apply", "preview"].includes(b.level) ? b.level : "apply";
        if (level !== "reco" && !fs.existsSync(path.join(d, "plan.json"))) return send(res, 400, { error: "아직 편집안이 없어요. 영상 준비(받아쓰기)가 끝난 뒤에 맡길 수 있어요." });
        for (const f of ["plan.json", "인터뷰.json"]) if (fs.existsSync(path.join(d, f))) fs.copyFileSync(path.join(d, f), path.join(d, f.replace(".json", ".맡기기전.json")));
        writeRefCandidates(d);
        const label = { reco: "추천까지", apply: "편집안 적용까지", preview: "미리보기 영상까지" }[level];
        chatRun(name, d, AUTO(level, ivText(readIv())), `🤖 다 맡길게 (${label})`);
        return send(res, 200, { ok: true });
      }
      if (what === "auto-undo" && req.method === "POST") {
        const bak = path.join(d, "plan.맡기기전.json");
        if (!fs.existsSync(bak)) return send(res, 404, { error: "되돌릴 게 없어요" });
        fs.copyFileSync(bak, path.join(d, "plan.json"));
        if (fs.existsSync(path.join(d, "인터뷰.맡기기전.json"))) fs.copyFileSync(path.join(d, "인터뷰.맡기기전.json"), ivFile);
        runJob(name, [[PY, ["-X", "utf8", "talk/build_talk.py", d]]]);
        return send(res, 200, { ok: true });
      }

      // 📎 자료: 목록 / 올리기 / 웹 캡처 / 지우기 / Claude가 자료 계획 만들기 / 체크한 것 적용
      const mDir = path.join(d, "자료"), mList = path.join(mDir, "목록.json");
      const readList = () => { try { return JSON.parse(fs.readFileSync(mList, "utf8")); } catch { return []; } };
      const writeList = (l) => { fs.mkdirSync(mDir, { recursive: true }); fs.writeFileSync(mList, JSON.stringify(l, null, 1), "utf8"); };
      if (what === "materials" && !parts[4] && req.method === "GET") {
        const meta = Object.fromEntries(readList().map((x) => [x.file, x]));
        const files = fs.existsSync(mDir) ? fs.readdirSync(mDir).filter((f) => !/^목록\.json$/.test(f) && /\.(png|jpe?g|webp|gif|mp4|mov|webm)$/i.test(f)) : [];
        const items = files.map((f) => ({ file: "자료/" + f, size: fs.statSync(path.join(mDir, f)).size, ...(meta["자료/" + f] || { kind: "upload" }) }));
        let planRows = []; try { planRows = JSON.parse(fs.readFileSync(path.join(d, "자료계획.json"), "utf8")); } catch {}
        return send(res, 200, { items, plan: planRows, running: !!chats[name]?.running });
      }
      if (what === "materials" && parts[4] === "upload" && req.method === "POST") {
        const nm = path.basename(decodeURIComponent(req.headers["x-name"] || "")).replace(/[\\/:*?"<>|]/g, "_");
        if (!/\.(png|jpe?g|webp|gif|mp4|mov|webm)$/i.test(nm)) return send(res, 400, { error: "이미지(png·jpg·webp·gif)나 영상(mp4·mov·webm)만 올릴 수 있어요" });
        fs.mkdirSync(mDir, { recursive: true });
        let fn = nm, n = 2; while (fs.existsSync(path.join(mDir, fn))) fn = nm.replace(/(\.[^.]+)$/, `_${n++}$1`);
        await new Promise((ok, bad) => { const w = fs.createWriteStream(path.join(mDir, fn)); req.pipe(w); w.on("finish", ok); w.on("error", bad); });
        const note = decodeURIComponent(req.headers["x-note"] || "");
        writeList([...readList().filter((x) => x.file !== "자료/" + fn), { file: "자료/" + fn, kind: "upload", note, at: today() }]);
        return send(res, 200, { ok: true, file: "자료/" + fn });
      }
      if (what === "materials" && parts[4] === "capture" && req.method === "POST") {
        const b = JSON.parse((await readBody(req)) || "{}");
        if (!/^https?:\/\//.test(b.url || "")) return send(res, 400, { error: "http:// 나 https:// 로 시작하는 주소를 넣어 주세요" });
        const args = ["-X", "utf8", "talk/capture_web.py", d, b.url, "--view", b.view === "desktop" ? "desktop" : "phone"];
        if (b.long) args.push("--long");
        if (b.name) args.push("--name", b.name);
        const r = await new Promise((ok) => {
          const p = spawn(PY, args, { cwd: SCRIPTS, env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
          let out = "", err = ""; p.stdout.on("data", (c) => (out += c)); p.stderr.on("data", (c) => (err += c));
          p.on("error", (e) => ok({ code: -1, out, err: e.message })); p.on("close", (code) => ok({ code, out, err }));
        });
        if (r.code !== 0) return send(res, 400, { error: (r.err.trim().split(String.fromCharCode(10)).pop() || "캡처 실패") });
        if (b.note) writeList(readList().map((x) => x.file === JSON.parse(r.out).file ? { ...x, note: b.note } : x));
        return send(res, 200, JSON.parse(r.out));
      }
      if (what === "materials" && parts[4] === "delete" && req.method === "POST") {
        const b = JSON.parse((await readBody(req)) || "{}");
        const f = inside(d, b.file || "");
        if (path.dirname(f) !== path.resolve(mDir) || !fs.existsSync(f)) return send(res, 404, { error: "없는 자료예요" });
        const trash = path.join(STUDIO, "휴지통"); fs.mkdirSync(trash, { recursive: true });
        fs.renameSync(f, path.join(trash, `자료_${name}__${Date.now()}_${path.basename(f)}`));
        writeList(readList().filter((x) => x.file !== b.file));
        return send(res, 200, { ok: true });
      }
      if (what === "flow") {
        const q = readFlowQ(d);
        if (req.method === "GET") return send(res, 200, { ...q, engineBusy: !!chats[name]?.running });
        const b = JSON.parse((await readBody(req)) || "{}");
        if (parts[4] === "cancel") { q.items = q.items.filter((x) => !(x.id === +b.id && ["wait", "fail", "noCredit", "needLogin"].includes(x.status))); writeFlowQ(d, q); return send(res, 200, { ok: true }); }
        if (parts[4] === "retry") { for (const x of q.items) if (["needLogin", "noCredit", "fail"].includes(x.status) && (!b.id || x.id === +b.id)) { x.status = "wait"; delete x.error; } writeFlowQ(d, q); const started = flowKick(name, d); FLOWQ.add(name); return send(res, 200, { ok: true, started }); }
        const add = (b.items || []).filter((x) => x && String(x.prompt || "").trim()).slice(0, 10);
        if (!add.length) return send(res, 400, { error: "만들 내용(프롬프트)을 적어 주세요" });
        let next = q.items.reduce((m, x) => Math.max(m, x.id), 0) + 1;
        for (const x of add) {
          const ref = x.ref ? String(x.ref).replace(/\\/g, "/") : null;
          if (ref && !fs.existsSync(inside(d, ref))) return send(res, 400, { error: `참고 이미지가 없어요: ${ref}` });
          q.items.push({ id: next++, kind: x.kind === "video" ? "video" : "image", prompt: String(x.prompt).trim().slice(0, 2000), ref, rowId: +x.rowId || null, replaces: x.replaces || null, n: Math.min(4, Math.max(1, +x.n || 1)), status: "wait", at: new Date().toISOString() });
        }
        writeFlowQ(d, q);
        const started = flowKick(name, d); FLOWQ.add(name);
        return send(res, 200, { ok: true, started, queued: add.length });
      }
      if (what === "materials" && ["find", "apply", "ego"].includes(parts[4]) && req.method === "POST") {
        if (chats[name]?.running) return send(res, 409, { error: "Claude가 아직 답하는 중이에요. 끝나면 다시 눌러 주세요." });
        if (parts[4] === "ego") {
          const b = JSON.parse((await readBody(req)) || "{}");
          if (!+b.id) return send(res, 400, { error: "어떤 자료인지 알려 주세요" });
          chatRun(name, d, MATERIAL_EGO(+b.id), `🔐 ${+b.id}번 자료를 ego로 가져와 줘`);
          return send(res, 200, { ok: true });
        }
        if (parts[4] === "find") { chatRun(name, d, MATERIAL_FIND(ivText(readIv())), "📎 이 영상에 넣을 자료 찾아 줘"); return send(res, 200, { ok: true }); }
        const b = JSON.parse((await readBody(req)) || "{}");
        const ids = (b.ids || []).map(Number).filter(Boolean);
        if (!ids.length) return send(res, 400, { error: "넣을 자료를 체크해 주세요" });
        if (!fs.existsSync(path.join(d, "plan.json"))) return send(res, 400, { error: "아직 편집안이 없어요" });
        fs.copyFileSync(path.join(d, "plan.json"), path.join(d, "plan.json.bak"));
        chatRun(name, d, MATERIAL_APPLY(ids), `📎 자료 ${ids.join(", ")}번 넣어 줘`);
        return send(res, 200, { ok: true });
      }
      for (const [k, f] of [["plan", "plan.json"], ["script", "script.md"]]) {
        if (what === k && req.method === "GET") return serveFile(req, res, path.join(d, f));
        if (what === k && req.method === "POST") {
          const body = await readBody(req);
          if (k === "plan") JSON.parse(body);
          if (fs.existsSync(path.join(d, f))) fs.copyFileSync(path.join(d, f), path.join(d, f + ".bak"));
          fs.writeFileSync(path.join(d, f), body, "utf8");
          return send(res, 200, { ok: true });
        }
      }
      if (what === "axis-optimize" && req.method === "POST") {
        const b = JSON.parse((await readBody(req)) || "{}");
        const axes = loadAxes();
        if (!axes[b.axis]) return send(res, 400, { error: "없는 항목이에요" });
        const pf = path.join(d, "plan.json");
        if (!fs.existsSync(pf)) return send(res, 400, { error: "아직 편집안이 없어요. 영상 준비가 끝난 뒤에 최적화할 수 있어요." });
        if (chats[name]?.running) return send(res, 409, { error: "Claude가 아직 답하는 중이에요. 끝나면 다시 눌러 주세요." });
        fs.copyFileSync(pf, pf + ".bak");
        chatRun(name, d, AX_OPTIMIZE(b.axis, axes[b.axis]), `⚡ [${b.axis}] 이 영상에 맞게 최적화해 줘`);
        return send(res, 200, { ok: true });
      }
      if (what === "axis" || what === "apply-pack") {   // 7축 옵션 하나 / TOP10 릴스 스타일 묶음 적용
        const b = JSON.parse(await readBody(req));
        const axes = loadAxes();
        const ORDER = ["디자인", "컷", "자막", "모션", "효과음", "음악", "기획"];   // 디자인 먼저 → 자막 스타일이 그 위에 덮이게
        const picks = what === "axis" ? [[b.axis, b.key]] : Object.entries(b.pack || {}).sort((x, y) => ORDER.indexOf(x[0]) - ORDER.indexOf(y[0]));
        const pf = path.join(d, "plan.json");
        const chatsOut = [];
        if (!fs.existsSync(pf)) return send(res, 400, { error: "이 프로젝트엔 아직 편집안(plan.json)이 없어요. 영상을 가져온 뒤(렌더링 화면) 적용할 수 있어요." });
        const plan = JSON.parse(fs.readFileSync(pf, "utf8"));
        fs.copyFileSync(pf, pf + ".bak");
        for (const [ax, key] of picks) {
          const o = axes[ax]?.options?.[key];
          if (!o) continue;
          for (const [k, v] of Object.entries(o.patch || {})) {
            if (v && typeof v === "object" && !Array.isArray(v)) plan[k] = { ...(plan[k] || {}), ...v };
            else if (v === null) delete plan[k];
            else plan[k] = v;
          }
          if (o.patch?.theme) { delete plan.recipe; if (plan.themeOverride) { const keep = { gfxY: plan.themeOverride.gfxY, capY: plan.themeOverride.capY }; plan.themeOverride = Object.fromEntries(Object.entries(keep).filter(([, x]) => x != null)); } }
          if (o.chat) chatsOut.push(o.chat);
          (plan.applied ||= {})[ax] = key;
        }
        if (b.extraChat) chatsOut.push(b.extraChat);
        fs.writeFileSync(pf, JSON.stringify(plan, null, 1), "utf8");
        runJob(name, [py("talk/build_talk.py", d)]);
        return send(res, 200, { ok: true, chat: chatsOut.join("\n\n") || null });
      }
      if (what === "recipe" || what === "addmotion") {   // 보관함에서 한 번에 적용
        const b = JSON.parse(await readBody(req));
        const pf = path.join(d, "plan.json");
        if (!fs.existsSync(pf)) return send(res, 400, { error: "이 프로젝트엔 아직 편집안(plan.json)이 없어요. 렌더링·AI 자체편집을 먼저." });
        const plan = JSON.parse(fs.readFileSync(pf, "utf8"));
        fs.copyFileSync(pf, pf + ".bak");
        if (what === "recipe") {
          const r = JSON.parse(fs.readFileSync(path.join(LIBDEF, "recipes.json"), "utf8"))[b.key];
          plan.recipe = b.key; if (r?.settings?.theme) plan.theme = r.settings.theme;
        } else {
          const m = JSON.parse(fs.readFileSync(path.join(LIBDEF, "motions.json"), "utf8"))[b.key];
          if (m.trans) {
            const c = plan.clips.reduce((best, c, i) => (c.from <= b.at && b.at <= c.to ? i : best), -1);
            if (c < 0) return send(res, 400, { error: "그 위치가 들어간 컷이 없어요" });
            plan.clips[c].trans = m.trans;
          } else {
            const bt = JSON.parse(JSON.stringify(m.beat)); bt.at = isNaN(+b.at) ? b.at : +b.at;
            if (bt.items) bt.items = bt.items.map((it, i) => ({ ...it, at: bt.at + 0.8 * (i + 1) }));
            plan.beats.push(bt);
          }
        }
        fs.writeFileSync(pf, JSON.stringify(plan, null, 1), "utf8");
        runJob(name, [py("talk/build_talk.py", d)]);
        return send(res, 200, { ok: true });
      }
      // 실시간 미리보기: plan.json → talk.json 을 바로 만들어 돌려줌 (0.5초 안팎)
      if (what === "build") {
        if (req.method === "POST") {
          const body = await readBody(req);
          if (body) { JSON.parse(body); fs.writeFileSync(path.join(d, "plan.json"), body, "utf8"); }
        }
        const out = await new Promise((ok) => {
          const p = spawn(PY, ["talk/build_talk.py", d], { cwd: SCRIPTS, env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
          let log = ""; p.stdout.on("data", (c) => (log += c)); p.stderr.on("data", (c) => (log += c));
          p.on("close", (code) => ok({ code, log }));
        });
        if (out.code !== 0) return send(res, 400, { error: out.log.trim().split("\n").slice(-3).join("\n") });
        return send(res, 200, { talk: JSON.parse(fs.readFileSync(path.join(d, "talk.json"), "utf8")), log: out.log.trim() });
      }
      if (what === "talk") return serveFile(req, res, path.join(d, "talk.json"));
      if (what === "recs") return send(res, 200, enrichRecs(d) || []);
      // 방금 적용한 스타일 취소 = 적용 직전에 저장해 둔 plan.json.bak 으로 되돌리기
      if (what === "undo-apply" && req.method === "POST") {
        const bak = path.join(d, "plan.json.bak");
        if (!fs.existsSync(bak)) return send(res, 400, { error: "되돌릴 이전 편집안이 없어요" });
        fs.copyFileSync(bak, path.join(d, "plan.json"));
        runJob(name, [py("talk/build_talk.py", d)]);
        return send(res, 200, { ok: true });
      }   // 분석 때 고른 추천 레퍼런스 3개 (+ 썸네일·적용 방법)
      // 컷 썸네일 (원본의 t초 화면, out/_thumbs 에 캐시)
      if (what === "thumb") {
        const t = Math.max(0, +u.searchParams.get("t") || 0).toFixed(2);
        const plan = JSON.parse(fs.readFileSync(path.join(d, "plan.json"), "utf8"));
        const dir = path.join(d, "out", "_thumbs"); fs.mkdirSync(dir, { recursive: true });
        const f = path.join(dir, `${t}.jpg`);
        if (!fs.existsSync(f)) await new Promise((ok) => {
          const p = spawn("ffmpeg", ["-v", "error", "-y", "-ss", t, "-i", path.join(d, plan.source), "-frames:v", "1", "-vf", "scale=120:-2", "-q:v", "5", f]);
          p.on("close", ok); p.on("error", ok);
        });
        return serveFile(req, res, f);
      }
      if (what === "words") {
        const wj = JSON.parse(fs.readFileSync(path.join(d, "whisper.json"), "utf8"));
        return send(res, 200, wj.segments.map((s) => ({ s: s.start, e: s.end, text: s.text.trim() })));
      }
      if (what === "run") {
        const step = u.searchParams.get("step");
        const b = req.method === "POST" ? JSON.parse((await readBody(req)) || "{}") : {};
        const S = {
          "avatar-check": [py("talk/avatar_render.py", d, "--avatar", meta.avatar || "")],
          "avatar-go": [py("talk/avatar_render.py", d, "--avatar", meta.avatar || "", "--yes")],
          "prep": [py("talk/prep_talk.py", b.video || path.join(d, "avatar_raw.mp4"), name, "--dir", d)],
          "auto": [...(fs.existsSync(path.join(d, "script.md")) ? [py("talk/script_to_plan.py", d)] : []), py("talk/build_talk.py", d), py("talk/render_talk.py", d, "--draft")],
          "draft": [py("talk/build_talk.py", d), py("talk/render_talk.py", d, "--draft")],
          "final": [py("talk/build_talk.py", d), py("talk/render_talk.py", d), py("talk/finish.py", d)],
          "finish": [py("talk/finish.py", d)],
          "fit": [py("talk/fit_length.py", d, "--target", String(Math.max(10, Math.min(600, +b.target || 75))))],   // 목표 길이 맞추기 (plan.json.bak 남김)
          "edl": [py("talk/build_talk.py", d), py("talk/export_edl.py", d)],   // 프리미어·다빈치용 EDL + SRT
        }[step];
        if (!S) return send(res, 400, { error: "알 수 없는 단계" });
        runJob(name, S);
        return send(res, 200, { ok: true });
      }
      if (what === "job") return send(res, 200, jobs[name] || { log: "", running: false });
      if (what === "outs-all") {   // EDL·SRT 같은 내보낸 파일까지 (마무리 화면 링크용)
        const o = path.join(d, "out");
        return send(res, 200, fs.existsSync(o) ? fs.readdirSync(o).filter((n) => /\.(edl|srt|txt|jpg|mp4)$/i.test(n)) : []);
      }
      if (what === "outs") {
        const o = path.join(d, "out");
        const list = fs.existsSync(o) ? fs.readdirSync(o).filter((n) => /\.(mp4|jpg|txt)$/.test(n) && !n.startsWith("still")).map((n) => ({ n, t: fs.statSync(path.join(o, n)).mtimeMs })).sort((a, b) => b.t - a.t).map((x) => x.n) : [];
        return send(res, 200, list);
      }
      if (what === "file") return serveFile(req, res, inside(d, ...parts.slice(4)));
    }
    send(res, 404, { error: "없음" });
  } catch (e) {
    send(res, 500, { error: String(e) });
  }
}).listen(PORT, () => console.log(`숏폼 스튜디오 앱: http://localhost:${PORT}`));
