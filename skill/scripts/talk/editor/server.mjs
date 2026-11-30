// 숏폼 스튜디오 앱 — 홈(영상 넣고 분석) → 기획 → 렌더링 → AI 자체편집 → 직접편집 → 마무리. 아바타는 홈의 선택 버튼으로만
// 의존성 없는 로컬 서버. 실행: node server.mjs   →  http://localhost:5178
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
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
const PY = process.platform === "win32" ? "python" : "python3";
const LIB = STUDIO + "/보관함";
const LIBDEF = path.resolve(HERE, "..", "library");

// ── Claude Code 엔진 찾기 (데스크톱 앱에 들어 있는 것 → 없으면 PATH 의 claude)
function findClaude() {
  const base = path.join(process.env.LOCALAPPDATA || "", "Claude-Data");
  const hits = [];
  try {
    for (const a of fs.readdirSync(base)) {
      const cc = path.join(base, a, "claude-code");
      if (!fs.existsSync(cc)) continue;
      for (const v of fs.readdirSync(cc)) for (const h of fs.readdirSync(path.join(cc, v))) {
        const f = path.join(cc, v, h, "claude.exe");
        if (fs.existsSync(f)) hits.push({ f, t: fs.statSync(f).mtimeMs });
      }
    }
  } catch {}
  hits.sort((a, b) => b.t - a.t);
  return hits[0]?.f || "claude";
}
const CLAUDE = findClaude();
const chats = {}; // id → { log: [{role,text}], running, sid }
const SYS = (proj) => `너는 사용자의 "숏폼 스튜디오 앱" 안에 들어 있는 편집 도우미야. 한국어로, 짧고 쉽게 답해. 전문용어는 풀어서.
지금 프로젝트 폴더(작업 디렉터리): ${proj || "(없음 — 새 프로젝트가 필요하면 만들어 줘)"}
쓸 수 있는 것 (shortform-studio 스킬, 스크립트 폴더 ${SCRIPTS.split(path.sep).join("/")}/talk):
- plan.json = 편집안 (clips: 완성 순서 컷, beats: 모션). 형식은 스킬 SKILL.md 의 "토킹헤드 모드" 참고.
- python talk/build_talk.py <폴더> → talk.json·자막확인.txt / python talk/render_talk.py <폴더> --draft → out/draft.mp4 (몇 분 걸림) / --still 3 8 → 장면 확인용 png
- script.md(대본+모션 표시) → python talk/script_to_plan.py <폴더>
- 편집 스타일 레시피: ${LIBDEF.split(path.sep).join("/")}/recipes.json (plan.json 의 "recipe" 키), 모션 부품: motions.json
- 사용자가 모은 레퍼런스: ${LIB}/refs.json (링크·메모·예시 영상 /lib/레퍼런스/…). "레퍼런스 분석해서 스타일로 만들어줘"라고 하면: 링크는 웹에서 읽고 영상 파일은 ffmpeg 로 프레임을 뽑아 보고 → 컷 간격·자막·색·효과음 특징을 정리 → recipes.json 에 새 레시피(name, desc, ref, settings) 또는 motions.json 에 부품을 추가하고, python talk/make_library.py --only <키> 로 예시 영상까지 만들어.
규칙: 사용자가 바꿔 달라는 것만 plan.json 에서 고치고, 고친 뒤 build_talk.py 를 돌려 자막확인.txt 로 확인해. 미리보기 렌더는 사용자가 원하거나 큰 변경일 때만 --draft 로.
HeyGen 아바타 생성(avatar_render.py --yes)처럼 돈이 드는 건 절대 직접 실행하지 말고 앱의 렌더링 화면 버튼을 누르라고 안내해.
답의 마지막 줄에 사용자가 앱에서 누를 다음 버튼을 한 줄로 알려 줘.`;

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

그다음 레퍼런스를 추천해 줘. 후보는 이 폴더의 _레퍼런스후보.json 에만 있어 (요즘 터지는 릴스 TOP10 · 편집 레시피 · 7축 선택지 · 내 레퍼런스). 후보에 없는 건 지어내지 마.
이 영상의 주제·말투·흐름·약점을 보고 "따라 하면 이 영상이 좋아질 것" 3개를 골라. 섞어서: 훅·구조를 배울 릴스(trend)를 1~2개, 편집 스타일(recipe 또는 axis)을 1~2개. 내 레퍼런스(myref)가 맞으면 우선해.
추천.json 으로 저장 (JSON 배열, 다른 글 없이):
[{"kind":"trend","code":"<trends[].code>","learn":"배울 점 한 마디(예: 손실 회피 훅)","why":"이 영상과 연결해서 왜 맞는지 1~2문장"},
 {"kind":"recipe","key":"<recipes[].key>","learn":"…","why":"…"},
 {"kind":"axis","axis":"<축 이름>","key":"<axes[축][].key>","learn":"…","why":"…"},
 {"kind":"myref","id":"<myRefs[].id>","learn":"…","why":"…"}]
${memo ? `\n사용자가 특히 봐 달라고 한 것: ${memo}` : ""}`;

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
    recipes: Object.entries(recipes).map(([key, r]) => ({ key, name: r.name, desc: r.desc })),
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
    "--allowedTools", "Read", "Edit", "Write", "Glob", "Grep", "Bash(python:*)", "Bash(ffmpeg:*)", "Bash(ffprobe:*)", "Bash(node:*)", "Bash(npx:*)", "Bash(npm run:*)",   // Node 로 도는 스킬(Remotion·Three.js 렌더 등)용. npm install 은 빼 둠 (패키지 새로 받기는 사용자 확인 후)
    "--add-dir", SCRIPTS, "--add-dir", STUDIO];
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
          c.running = false;
          setTimeout(() => killTree(p), 3000);
        }
      } catch {}
    }
  });
  p.stderr.on("data", (d) => (cur.err = (cur.err || "") + d.toString("utf8")));
  p.on("error", (e) => { cur.text += String.fromCharCode(10) + "⚠ Claude 엔진을 실행하지 못했어요: " + e.message; c.running = false; });
  p.on("close", () => {
    c.running = false;
    if (/Not logged in|\/login/i.test(cur.text + (cur.err || ""))) cur.login = true;
    if (!cur.text.trim()) cur.text = "⚠ 답이 비었어요. " + (cur.err || "").slice(0, 300);
  });
}

const MIME = { ".js": "text/javascript; charset=utf-8", ".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8", ".mp4": "video/mp4", ".mov": "video/quicktime", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".png": "image/png", ".jpg": "image/jpeg", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8" };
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
      if (parts[2] === "reset") { delete chats[u.searchParams.get("id") || "_home"]; return send(res, 200, { ok: true }); }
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

    // ── 7축 보관함 (기획·컷·자막·모션·디자인·효과음·음악)
    if (parts[0] === "api" && parts[1] === "axes") {
      const axes = JSON.parse(fs.readFileSync(path.join(LIBDEF, "axes.json"), "utf8"));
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
      const runPy = (args) => new Promise((ok) => {
        const p = spawn(PY, ["-X", "utf8", "talk/skill_tool.py", ...args], { cwd: SCRIPTS, env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
        let out = "", err = ""; p.stdout.on("data", (c) => (out += c)); p.stderr.on("data", (c) => (err += c));
        p.on("close", (code) => ok({ code, out, err }));
      });
      if (!parts[2] && req.method === "GET") {
        const r = await runPy(["list", ...SKILL_SRC]);
        return r.code === 0 ? send(res, 200, r.out) : send(res, 500, { error: r.err.trim().split(String.fromCharCode(10)).pop() });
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
      const name = `${today()}_${b.name.replace(/[\\/:*?"<>|]/g, "")}`;
      const d = inside(ROOT, name);
      fs.mkdirSync(d, { recursive: true });
      if (!fs.existsSync(path.join(d, "script.md"))) fs.writeFileSync(path.join(d, "script.md"), SCRIPT_TEMPLATE(b.name), "utf8");
      fs.writeFileSync(path.join(d, "project.json"), JSON.stringify({ mode: b.mode || "avatar", avatar: b.avatar || null, pack: b.pack || null, ref: b.ref || null }, null, 1), "utf8");
      return send(res, 200, { name });
    }

    if (parts[0] === "api" && parts[1] === "p") {
      const name = parts[2], d = inside(ROOT, name), what = parts[3];
      const meta = fs.existsSync(path.join(d, "project.json")) ? JSON.parse(fs.readFileSync(path.join(d, "project.json"), "utf8")) : {};
      if (what === "info") return send(res, 200, { ...meta, has: Object.fromEntries(["script.md", "src.mp4", "avatar_raw.mp4", "whisper.json", "plan.json", "talk.json", "분석.md", "contact.jpg"].map((f) => [f, fs.existsSync(path.join(d, f))])) });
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
      if (what === "axis" || what === "apply-pack") {   // 7축 옵션 하나 / TOP10 릴스 스타일 묶음 적용
        const b = JSON.parse(await readBody(req));
        const axes = JSON.parse(fs.readFileSync(path.join(LIBDEF, "axes.json"), "utf8"));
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
        }[step];
        if (!S) return send(res, 400, { error: "알 수 없는 단계" });
        runJob(name, S);
        return send(res, 200, { ok: true });
      }
      if (what === "job") return send(res, 200, jobs[name] || { log: "", running: false });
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
