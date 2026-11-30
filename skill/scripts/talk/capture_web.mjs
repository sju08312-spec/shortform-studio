// capture_web.py 가 부르는 캡처 엔진: 크롬을 화면 없이 띄우고(개발자 도구 연결) 정확한 화면 크기로 찍는다.
//   node capture_web.mjs <chrome경로> <주소> <출력.png> <폭> <높이> <배율> <mobile 0|1> <long 0|1> <대기ms> [userAgent]
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [chrome, url, out, W, H, DPR, MOBILE, LONG, WAIT, UA] = process.argv.slice(2);
const w = +W, h = +H, dpr = +DPR, mobile = MOBILE === "1", long = LONG === "1", wait = +WAIT || 5000;
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "sfs_cap_"));
const proc = spawn(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
  `--user-data-dir=${prof}`, "--remote-debugging-port=0", "--lang=ko-KR", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bye = (code, msg) => {
  if (msg) console.error(msg);
  try { proc.kill(); } catch {}
  setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch {} process.exit(code); }, 600);
};
setTimeout(() => bye(1, "시간 초과 (90초)"), 90000);

let port = 0;
for (let i = 0; i < 100 && !port; i++) {
  await sleep(150);
  try { port = +fs.readFileSync(path.join(prof, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch {}
}
if (!port) bye(1, "크롬을 띄우지 못했어요");
const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const ws = new WebSocket(pages.find((p) => p.type === "page").webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const wait4 = {}; const events = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && wait4[d.id]) { wait4[d.id](d); delete wait4[d.id]; } else if (d.method) events.push(d.method); };
const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; wait4[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });

await cdp("Page.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile });
if (UA) await cdp("Emulation.setUserAgentOverride", { userAgent: UA });
const nav = await cdp("Page.navigate", { url });
if (nav.result?.errorText) bye(1, "페이지를 열지 못했어요: " + nav.result.errorText);
for (let i = 0; i < 60 && !events.includes("Page.loadEventFired"); i++) await sleep(250);
await sleep(wait);   // 늦게 뜨는 그림·글꼴 기다리기
let clip;
if (long) {
  // 아래까지 한 번 내려서 늦게 불러오는 그림을 깨운 뒤 위로
  await cdp("Runtime.evaluate", { expression: "window.scrollTo(0, document.body.scrollHeight)" }); await sleep(1200);
  await cdp("Runtime.evaluate", { expression: "window.scrollTo(0, 0)" }); await sleep(600);
  const m = await cdp("Page.getLayoutMetrics");
  const full = Math.min(Math.ceil(m.result.cssContentSize?.height ?? h), mobile ? 5200 : 7000);
  clip = { x: 0, y: 0, width: w, height: Math.max(h, full), scale: 1 };
}
const shot = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: !!long, ...(clip ? { clip } : {}) });
if (!shot.result?.data) bye(1, "캡처에 실패했어요");
fs.writeFileSync(out, Buffer.from(shot.result.data, "base64"));
ws.close();
bye(0);
