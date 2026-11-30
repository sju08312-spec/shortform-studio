// 토킹헤드 숏폼 자동 편집 컴포지션 — talk.json 하나로
// 점프컷·펀치인 줌 / 단어 하이라이트 자막 / 훅·키워드·카드·리스트·숫자·VS·CTA 모션그래픽 / 효과음·BGM 덕킹 / 진행막대
import React from "react";
import {
  AbsoluteFill, Audio, Easing, interpolate, OffthreadVideo, Sequence, spring, staticFile,
  useCurrentFrame, useVideoConfig, CalculateMetadataFunction,
} from "remotion";
import type { Beat, Page, Seg, TalkProps, Theme } from "./types";
import { useFont } from "../studio/fonts";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const calcTalkMetadata: CalculateMetadataFunction<TalkProps> = ({ props }) => {
  const fps = props.fps ?? 30;
  return { fps, width: 1080, height: 1920, durationInFrames: Math.max(1, Math.round(props.total * fps)) };
};

const ring = (color: string, w: number) => {
  const o: string[] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    o.push(`${(Math.cos(a) * w).toFixed(1)}px ${(Math.sin(a) * w).toFixed(1)}px 0 ${color}`);
  }
  return o.join(",");
};

// 그래픽이 놓이는 세로 위치(얼굴과 자막 사이). theme.gfxY 0~1
const gy = (t: Theme) => (t.gfxY ?? 0.45) * 1920;

const useSpring = (delay = 0, cfg = { damping: 11, stiffness: 190, mass: 0.6 }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: f - delay, fps, config: cfg });
};

// ───────── 영상 구간 (점프컷 + 펀치인)
const SegView: React.FC<{ seg: Seg; frames: number; src: string; grade?: string; voiceVol: number }> = ({ seg, frames, src, grade, voiceVol }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const z = seg.zoom ?? 1;
  const drift = interpolate(f, [0, frames], [0, 0.025], clamp); // 구간 안에서 아주 천천히 다가감
  let scale = z + drift;
  let extra = "";
  let blur = 0;
  if (seg.trans === "zoom") {
    const p = interpolate(f, [0, 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
    scale *= 1 + 0.12 * (1 - p);
  }
  if (seg.trans === "whip") {
    const p = interpolate(f, [0, 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
    extra = ` translateX(${(1 - p) * 260}px)`;
    blur = (1 - p) * 18;
  }
  const flash = seg.trans === "flash" ? interpolate(f, [0, 5], [0.85, 0], clamp) : 0;
  const ox = (seg.ox ?? 0.5) * 100, oy = (seg.oy ?? 0.32) * 100;
  const n = frames;
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
      <OffthreadVideo
        src={staticFile(src)}
        startFrom={Math.round(seg.from * fps)}
        volume={(i) => voiceVol * interpolate(i, [0, 2, n - 2, n], [0, 1, 1, 0], clamp)}
        style={{
          width: "100%", height: "100%", objectFit: "cover",
          transform: `scale(${scale})${extra}`, transformOrigin: `${ox}% ${oy}%`,
          filter: [grade, blur ? `blur(${blur}px)` : ""].filter(Boolean).join(" ") || undefined,
        }}
      />
      {flash > 0 ? <AbsoluteFill style={{ background: "#fff", opacity: flash }} /> : null}
    </AbsoluteFill>
  );
};

// ───────── 단어 하이라이트 자막 (현재 단어 = 강조색 박스)
const Caption: React.FC<{ page: Page; theme: Theme; dim: boolean; beats?: Beat[] }> = ({ page, theme, dim, beats = [] }) => {
  const f = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const fam = useFont(theme.capFont);
  const t = page.s + f / fps;
  const s = useSpring(0, { damping: 13, stiffness: 260, mass: 0.5 });
  // 자막 스타일: box(현재 단어 색 박스) · color(현재 단어 색만) · karaoke(안 읽은 단어 흐리게) · plain(강조어만 색) · boxline(줄 전체 검정 박스) · single(한 단어씩 크게)
  const cs = theme.capStyle ?? "box";
  const words = cs === "single" ? page.words.filter((w) => t >= w.s - 0.02 && t < w.e + 0.02).slice(0, 1) : page.words;
  const lineBox = cs === "boxline";
  return (
    <div style={{ position: "absolute", left: 40, right: 40, top: (theme.capY + (splitH(theme) + 0.05 - theme.capY) * splitAmount(page.s + useCurrentFrame() / fps, beats)) * height, transform: `translateY(-50%) scale(${0.85 + 0.15 * s})`, display: "flex", justifyContent: "center", opacity: dim ? 0.0 : 1 }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "6px 14px", background: lineBox ? "rgba(0,0,0,.72)" : undefined, padding: lineBox ? "12px 26px 16px" : 0, borderRadius: lineBox ? 18 : 0 }}>
      {words.map((w, i) => {
        const active = t >= w.s && t < w.e + 0.02;
        const said = t >= w.s;
        const em = !!w.em;
        let color = em ? theme.accent : theme.capColor ?? "#FFFFFF";
        let bg = "transparent";
        if (cs === "box" && active) { color = theme.ink; bg = theme.accent; }
        if ((cs === "color" || cs === "karaoke" || cs === "boxline") && active) color = theme.accent;
        const pop = active && cs !== "plain" ? interpolate(t - w.s, [0, 0.08], [cs === "single" ? 1.35 : 1.12, 1], clamp) : 1;
        const op = cs === "karaoke" && !said ? 0.45 : 1;
        const size = theme.capSize * (em ? 1.08 : 1) * (cs === "single" ? 1.55 : 1);
        return (
          <span key={i} style={{
            fontFamily: fam, fontWeight: theme.capWeight ?? 900, fontSize: size, lineHeight: 1.18,
            color, padding: "2px 12px 6px", borderRadius: 14, background: bg,
            textShadow: bg !== "transparent" || lineBox ? "none" : ring(theme.capStroke ?? "#000", cs === "single" ? 10 : 7) + ",0 6px 14px rgba(0,0,0,.45)",
            transform: `scale(${pop})`, display: "inline-block", opacity: op, whiteSpace: "pre",
          }}>{w.t}</span>
        );
      })}
      </div>
    </div>
  );
};

// ───────── 모션그래픽 비트들
const HookBeat: React.FC<{ b: Extract<Beat, { type: "hook" }>; theme: Theme; frames: number }> = ({ b, theme, frames }) => {
  const f = useCurrentFrame();
  const fam = useFont(theme.punchFont);
  const sub = useFont(theme.capFont);
  const out = interpolate(f, [frames - 6, frames], [1, 0], clamp);
  const lines = b.text.split("\n");
  let k = 0;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: gy(theme), textAlign: "center", opacity: out }}>
      {b.sub ? <SubTag text={b.sub} theme={theme} fam={sub} /> : null}
      {lines.map((ln, li) => (
        <div key={li} style={{ fontFamily: fam, fontSize: 128, lineHeight: 1.08, color: li === lines.length - 1 ? theme.accent : "#fff", textShadow: ring("#000", 11) + ",0 14px 30px rgba(0,0,0,.5)" }}>
          {[...ln].map((ch, i) => <Pop key={i} delay={4 + k++ * 1.6}>{ch}</Pop>)}
        </div>
      ))}
    </div>
  );
};

const Pop: React.FC<{ delay: number; children: React.ReactNode }> = ({ delay, children }) => {
  const s = useSpring(delay, { damping: 9, stiffness: 230, mass: 0.55 });
  return <span style={{ display: "inline-block", whiteSpace: "pre", transform: `translateY(${(1 - s) * 50}px) scale(${0.3 + 0.7 * s}) rotate(${(1 - s) * -8}deg)`, opacity: s > 0.02 ? 1 : 0 }}>{children}</span>;
};

const SubTag: React.FC<{ text: string; theme: Theme; fam: string }> = ({ text, theme, fam }) => {
  const s = useSpring(0);
  return (
    <div style={{ display: "inline-block", marginBottom: 18, transform: `scale(${s})`, background: theme.accent, color: theme.ink, fontFamily: fam, fontWeight: 900, fontSize: 46, padding: "8px 26px 10px", borderRadius: 999 }}>{text}</div>
  );
};

const KeywordBeat: React.FC<{ b: Extract<Beat, { type: "keyword" }>; theme: Theme; frames: number }> = ({ b, theme, frames }) => {
  const f = useCurrentFrame();
  const { height } = useVideoConfig();
  const fam = useFont(theme.punchFont);
  const s = useSpring(0, { damping: 8, stiffness: 240, mass: 0.6 });
  const shake = f < 8 ? Math.sin(f * 2.3) * (8 - f) * 1.2 : 0;
  const out = interpolate(f, [frames - 5, frames], [1, 0], clamp);
  return (
    <div style={{ position: "absolute", left: 30, right: 30, top: (b.y ?? (theme.gfxY ?? 0.45) + 0.06) * height, textAlign: "center", transform: `translateY(-50%) translateX(${shake}px) scale(${0.2 + 0.8 * s}) rotate(${(1 - s) * 10 - 2}deg)`, opacity: out }}>
      <span style={{ fontFamily: fam, fontSize: b.size ?? 150, lineHeight: 1.05, color: b.color ?? theme.accent, textShadow: ring("#000", 12) + ",0 16px 30px rgba(0,0,0,.45)", whiteSpace: "pre-wrap", wordBreak: "keep-all" }}>{b.text}</span>
    </div>
  );
};

const CardBeat: React.FC<{ b: Extract<Beat, { type: "card" }>; theme: Theme; frames: number }> = ({ b, theme, frames }) => {
  const f = useCurrentFrame();
  const fam = useFont(theme.punchFont);
  const cap = useFont(theme.capFont);
  const inP = interpolate(f, [0, 7], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const outP = interpolate(f, [frames - 6, frames], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  const bg = b.bg ?? theme.accent2;
  const ink = b.ink ?? "#fff";
  const em = useSpring(5, { damping: 7, stiffness: 200, mass: 0.7 });
  const bob = Math.sin(f / 7) * 8;
  return (
    <AbsoluteFill style={{ background: bg, clipPath: `circle(${inP * 120 * (1 - outP)}% at 50% 45%)`, alignItems: "center", justifyContent: "center", flexDirection: "column", padding: 70 }}>
      <Dots color={ink} />
      {b.emoji ? <div style={{ fontSize: 230, transform: `scale(${em}) translateY(${bob}px)`, marginBottom: 30 }}>{b.emoji}</div> : null}
      <div style={{ fontFamily: fam, fontSize: 124, lineHeight: 1.1, color: ink, textAlign: "center", wordBreak: "keep-all" }}>
        {b.text.split("\n").map((ln, i) => <div key={i}>{[...ln].map((ch, j) => <Pop key={j} delay={3 + j * 1.4 + i * 6}>{ch}</Pop>)}</div>)}
      </div>
      {b.sub ? <div style={{ marginTop: 34, fontFamily: cap, fontWeight: 900, fontSize: 52, color: ink, opacity: interpolate(f, [10, 16], [0, 0.9], clamp) }}>{b.sub}</div> : null}
    </AbsoluteFill>
  );
};

const Dots: React.FC<{ color: string }> = ({ color }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ opacity: 0.1, backgroundImage: `radial-gradient(${color} 3px, transparent 3.5px)`, backgroundSize: "56px 56px", backgroundPosition: `${f * 0.8}px ${f * 0.5}px` }} />
  );
};

const ListBeat: React.FC<{ b: Extract<Beat, { type: "list" }>; theme: Theme; frames: number }> = ({ b, theme, frames }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fam = useFont(theme.capFont);
  const pf = useFont(theme.punchFont);
  const t = b.s + f / fps;
  const inS = useSpring(0);
  const out = interpolate(f, [frames - 6, frames], [1, 0], clamp);
  return (
    <div style={{ position: "absolute", left: 60, right: 60, top: gy(theme), transform: `translateY(${(1 - inS) * -80}px)`, opacity: out * Math.min(1, inS * 1.5) }}>
      <div style={{ background: "rgba(255,255,255,0.96)", borderRadius: 34, padding: "34px 40px 30px", boxShadow: "0 20px 50px rgba(0,0,0,.28)" }}>
        <div style={{ fontFamily: pf, fontSize: 64, color: theme.ink, marginBottom: 14 }}>{b.title}</div>
        {b.items.map((it, i) => {
          const on = t >= it.at;
          const p = interpolate(t - it.at, [0, 0.22], [0, 1], clamp);
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 20, margin: "14px 0", opacity: on ? 1 : 0.28, transform: `translateX(${on ? (1 - p) * 40 : 0}px)` }}>
              <div style={{ width: 62, height: 62, borderRadius: 18, flex: "0 0 62px", background: on ? theme.accent : "#E6E6E6", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: pf, fontSize: 40, color: theme.ink, transform: `scale(${on ? 0.7 + 0.3 * p : 1})` }}>{on ? "✓" : i + 1}</div>
              <div style={{ fontFamily: fam, fontWeight: 900, fontSize: 50, color: theme.ink, wordBreak: "keep-all" }}>{it.text}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const ChapterBeat: React.FC<{ b: Extract<Beat, { type: "chapter" }>; theme: Theme; frames: number }> = ({ b, theme, frames }) => {
  const f = useCurrentFrame();
  const fam = useFont(theme.punchFont);
  const s = useSpring(0);
  const out = interpolate(f, [frames - 6, frames], [1, 0], clamp);
  return (
    <div style={{ position: "absolute", left: 56, top: 200, opacity: out, transform: `translateX(${(1 - s) * -400}px)` }}>
      <div style={{ background: theme.ink, color: theme.accent, fontFamily: fam, fontSize: 56, padding: "12px 32px 14px", borderRadius: 16, boxShadow: `8px 8px 0 ${theme.accent}` }}>{b.text}</div>
    </div>
  );
};

const EmojiBeat: React.FC<{ b: Extract<Beat, { type: "emoji" }>; frames: number }> = ({ b, frames }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const s = useSpring(0, { damping: 7, stiffness: 220, mass: 0.6 });
  const out = interpolate(f, [frames - 5, frames], [1, 0], clamp);
  const bob = Math.sin(f / 5) * 10;
  return (
    <div style={{ position: "absolute", left: (b.x ?? 0.8) * width, top: (b.y ?? 0.3) * height, transform: `translate(-50%,-50%) scale(${s}) rotate(${(1 - s) * 40 + Math.sin(f / 6) * 6}deg) translateY(${bob}px)`, fontSize: b.size ?? 170, opacity: out, filter: "drop-shadow(0 10px 16px rgba(0,0,0,.35))" }}>{b.text}</div>
  );
};

const NumberBeat: React.FC<{ b: Extract<Beat, { type: "number" }>; theme: Theme; frames: number }> = ({ b, theme, frames }) => {
  const f = useCurrentFrame();
  const fam = useFont(theme.punchFont);
  const cap = useFont(theme.capFont);
  const p = interpolate(f, [2, Math.min(24, frames * 0.6)], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const s = useSpring(0);
  const out = interpolate(f, [frames - 5, frames], [1, 0], clamp);
  const v = Math.round(b.value * p).toLocaleString("ko-KR");
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: gy(theme), textAlign: "center", opacity: out, transform: `scale(${0.6 + 0.4 * s})` }}>
      <div style={{ fontFamily: fam, fontSize: 210, color: theme.accent, textShadow: ring("#000", 13) }}>{b.prefix ?? ""}{v}{b.suffix ?? ""}</div>
      {b.label ? <div style={{ display: "inline-block", marginTop: 6, background: "#fff", color: theme.ink, fontFamily: cap, fontWeight: 900, fontSize: 50, padding: "8px 26px 12px", borderRadius: 14 }}>{b.label}</div> : null}
    </div>
  );
};

const VersusBeat: React.FC<{ b: Extract<Beat, { type: "versus" }>; theme: Theme; frames: number }> = ({ b, theme, frames }) => {
  const f = useCurrentFrame();
  const fam = useFont(theme.punchFont);
  const cap = useFont(theme.capFont);
  const l = useSpring(0), r = useSpring(6), vs = useSpring(11, { damping: 6, stiffness: 260, mass: 0.6 });
  const out = interpolate(f, [frames - 6, frames], [1, 0], clamp);
  const box = (txt: string, sub: string | undefined, bg: string, ink: string, sp: number, dir: number) => (
    <div style={{ flex: 1, background: bg, color: ink, borderRadius: 30, padding: dir < 0 ? "40px 70px 40px 20px" : "40px 20px 40px 70px", textAlign: "center", transform: `translateX(${(1 - sp) * dir * 600}px)`, boxShadow: "0 16px 40px rgba(0,0,0,.3)" }}>
      <div style={{ fontFamily: fam, fontSize: Math.min(84, Math.floor(330 / Math.max(1, [...txt].length) * 1.35)), lineHeight: 1.1, wordBreak: "keep-all" }}>{txt}</div>
      {sub ? <div style={{ fontFamily: cap, fontWeight: 900, fontSize: 40, marginTop: 12, opacity: 0.85 }}>{sub}</div> : null}
    </div>
  );
  return (
    <div style={{ position: "absolute", left: 50, right: 50, top: gy(theme), display: "flex", gap: 30, alignItems: "center", opacity: out }}>
      {box(b.left, b.leftSub, "#2B2B2B", "#fff", l, -1)}
      <div style={{ position: "absolute", left: "50%", top: "50%", transform: `translate(-50%,-50%) scale(${vs})`, fontFamily: fam, fontSize: 90, color: theme.ink, background: theme.accent, width: 150, height: 150, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2, boxShadow: "0 10px 30px rgba(0,0,0,.3)" }}>VS</div>
      {box(b.right, b.rightSub, theme.accent2, "#fff", r, 1)}
    </div>
  );
};

const CtaBeat: React.FC<{ b: Extract<Beat, { type: "cta" }>; theme: Theme; frames: number }> = ({ b, theme }) => {
  const f = useCurrentFrame();
  const fam = useFont(theme.punchFont);
  const cap = useFont(theme.capFont);
  const s = useSpring(0, { damping: 9, stiffness: 200, mass: 0.7 });
  const pulse = 1 + Math.sin(f / 4) * 0.03;
  return (
    <div style={{ position: "absolute", left: 60, right: 60, top: gy(theme), textAlign: "center", transform: `scale(${s * pulse})` }}>
      <div style={{ background: theme.accent, borderRadius: 40, padding: "36px 30px 40px", boxShadow: "0 20px 50px rgba(0,0,0,.3)" }}>
        <div style={{ fontFamily: fam, fontSize: 88, lineHeight: 1.12, color: theme.ink, wordBreak: "keep-all", whiteSpace: "pre-line" }}>{b.text}</div>
        {b.sub ? <div style={{ fontFamily: cap, fontWeight: 900, fontSize: 46, color: theme.ink, marginTop: 14, opacity: 0.8 }}>{b.sub}</div> : null}
      </div>
    </div>
  );
};

const BeatView: React.FC<{ b: Beat; theme: Theme; frames: number }> = ({ b, theme, frames }) => {
  switch (b.type) {
    case "hook": return <HookBeat b={b} theme={theme} frames={frames} />;
    case "keyword": return <KeywordBeat b={b} theme={theme} frames={frames} />;
    case "card": return <CardBeat b={b} theme={theme} frames={frames} />;
    case "list": return <ListBeat b={b} theme={theme} frames={frames} />;
    case "chapter": return <ChapterBeat b={b} theme={theme} frames={frames} />;
    case "emoji": return <EmojiBeat b={b} frames={frames} />;
    case "number": return <NumberBeat b={b} theme={theme} frames={frames} />;
    case "versus": return <VersusBeat b={b} theme={theme} frames={frames} />;
    case "cta": return <CtaBeat b={b} theme={theme} frames={frames} />;
    case "split": return <SplitBeat b={b} theme={theme} frames={frames} />;
  }
};

// ───────── 상단 고정 제목 / 진행막대
const TopTitle: React.FC<{ text: string; theme: Theme; from?: number; beats?: Beat[] }> = ({ text, theme, from = 0, beats = [] }) => {
  const fam = useFont(theme.punchFont);
  const s0 = useSpring(0);
  const { fps } = useVideoConfig();
  const s = s0 * (1 - splitAmount(from + useCurrentFrame() / fps, beats));
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 96, textAlign: "center", transform: `translateY(${(1 - s) * -60}px)`, opacity: s }}>
      <span style={{ fontFamily: fam, fontSize: 62, lineHeight: 1.25, color: "#fff", background: "rgba(0,0,0,.78)", padding: "10px 28px 14px", borderRadius: 16, boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone", whiteSpace: "pre-wrap" }}>
        {text.split(/(\*[^*]+\*)/g).map((p, i) => p.startsWith("*") ? <span key={i} style={{ color: theme.accent }}>{p.slice(1, -1)}</span> : p)}
      </span>
    </div>
  );
};

const Progress: React.FC<{ theme: Theme }> = ({ theme }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return <div style={{ position: "absolute", left: 0, bottom: 0, height: 12, width: `${(f / durationInFrames) * 100}%`, background: theme.accent }} />;
};

// ───────── BGM: 토킹헤드는 말이 계속 나오므로 처음부터 작게(vol) 깔고, 맨 끝 1초 페이드아웃
const Bgm: React.FC<{ src: string; vol: number; total: number }> = ({ src, vol, total }) => (
  <Audio src={staticFile(src)} loop volume={(f) => vol * interpolate(f, [0, 8, total - 30, total], [0, 1, 1, 0], clamp)} />
);

// ───────── 전체
// ───────── 시점 이동(리프트): 큰 그래픽이 나오는 동안 화면을 살짝 키우며 위로 올려 얼굴을 위쪽으로 피신
const LIFT_TYPES = new Set(["list", "versus", "number", "cta", "hook", "keyword"]);
const liftRanges = (beats: Beat[]) => {
  const r = beats.filter((b) => LIFT_TYPES.has(b.type)).map((b) => [b.s, b.e]).sort((a, b) => a[0] - b[0]);
  const m: number[][] = [];
  for (const x of r) {
    if (m.length && x[0] - m[m.length - 1][1] < 1.2) m[m.length - 1][1] = Math.max(m[m.length - 1][1], x[1]); // 가까운 그래픽은 하나로 이어서 화면이 출렁이지 않게
    else m.push([...x]);
  }
  return m;
};
// ───────── 위아래 나누기(split): 영상을 아래로 내려 얼굴을 화면 아래에, 위에는 제목 띠 + 정보 패널 (슈카월드 방식)
const SPLIT_RAMP = 0.3;
const splitH = (t: Theme) => t.splitH ?? 0.4;
const splitAmount = (t: number, beats: Beat[]) => {
  let v = 0;
  for (const b of beats) {
    if (b.type !== "split") continue;
    const a = Math.min(1, Math.max(0, (t - b.s) / SPLIT_RAMP));
    const c = Math.min(1, Math.max(0, (b.e - t) / SPLIT_RAMP));
    v = Math.max(v, Math.min(a, c));
  }
  return Easing.inOut(Easing.cubic)(v);
};

const VideoLayer: React.FC<{ p: TalkProps; children: React.ReactNode }> = ({ p, children }) => {
  const f = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const t = f / fps, ramp = 0.3;
  const q = splitAmount(t, p.beats);
  const L = p.theme.lift ?? 0;
  let v = 0;
  if (L) {
    for (const [s, e] of liftRanges(p.beats)) {
      const a = Math.min(1, Math.max(0, (t - s + ramp) / ramp));
      const b = Math.min(1, Math.max(0, (e - t + ramp * 0.3) / ramp));
      v = Math.max(v, Math.min(a, b));
    }
  }
  const k = Easing.inOut(Easing.cubic)(v) * (1 - q);
  const S = p.theme.liftScale ?? 1.25;
  const oy = (p.segs[0]?.oy ?? 0.3) * 100, ox = (p.segs[0]?.ox ?? 0.5) * 100;
  const dy = -L * k + q * splitH(p.theme) * height;
  return (
    <AbsoluteFill style={{ transform: `translateY(${dy}px) scale(${1 + (S - 1) * k})`, transformOrigin: `${ox}% ${oy}%` }}>
      {children}
    </AbsoluteFill>
  );
};

const SplitBeat: React.FC<{ b: Extract<Beat, { type: "split" }>; theme: Theme; frames: number }> = ({ b, theme }) => {
  const f = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const t = b.s + f / fps;
  const q = Easing.inOut(Easing.cubic)(Math.min(1, Math.max(0, Math.min((t - b.s) / SPLIT_RAMP, (b.e - t) / SPLIT_RAMP))));
  const H = splitH(theme) * height;
  const pf = useFont(theme.punchFont);
  const cf = useFont(theme.capFont);
  const bg = b.bg ?? theme.paper;
  const colors = [theme.accent, theme.accent2, "#2B2B2B"];
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: H, transform: `translateY(${-(1 - q) * H}px)`, background: bg, overflow: "hidden", boxShadow: "0 10px 30px rgba(0,0,0,.25)" }}>
      <div style={{ background: "#111", padding: "70px 40px 26px", textAlign: "center", fontFamily: pf, fontSize: 72, lineHeight: 1.15, color: "#fff", wordBreak: "keep-all", whiteSpace: "pre-line" }}>
        {b.title.split(/(\*[^*]+\*)/g).map((x, i) => x.startsWith("*") ? <span key={i} style={{ color: theme.accent }}>{x.slice(1, -1)}</span> : x)}
      </div>
      <div style={{ padding: "30px 44px", display: "flex", flexWrap: "wrap", gap: 18, justifyContent: "center", alignContent: "center", height: H - 250 }}>
        {b.emoji ? <div style={{ width: "100%", textAlign: "center", fontSize: 120 }}>{b.emoji}</div> : null}
        {b.text ? <div style={{ width: "100%", textAlign: "center", fontFamily: pf, fontSize: 96, color: theme.ink, wordBreak: "keep-all", whiteSpace: "pre-line" }}>{b.text}</div> : null}
        {(b.items ?? []).map((it, i) => {
          const d = t - it.at;
          if (d < 0) return null;
          const sp = spring({ frame: d * fps, fps, config: { damping: 9, stiffness: 230, mass: 0.55 } });
          const c = colors[i % colors.length];
          return (
            <span key={i} style={{ display: "inline-block", transform: `scale(${0.3 + 0.7 * sp}) rotate(${(1 - sp) * -10}deg)`, opacity: sp > 0.02 ? 1 : 0, background: c, color: c === theme.accent ? theme.ink : "#fff", fontFamily: cf, fontWeight: 900, fontSize: 56, padding: "10px 28px 14px", borderRadius: 999, boxShadow: "0 6px 16px rgba(0,0,0,.15)" }}>{it.text}</span>
          );
        })}
      </div>
    </div>
  );
};

export const Talk: React.FC<TalkProps> = (p) => {
  const { fps, durationInFrames } = useVideoConfig();
  const F = (s: number) => Math.round(s * fps);
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <VideoLayer p={p}>
      {p.segs.map((s, i) => {
        const from = F(s.at);
        const frames = Math.max(1, F(s.at + (s.to - s.from)) - from);
        return (
          <Sequence key={"v" + i} from={from} durationInFrames={frames} name={`구간 ${i + 1}`}>
            <SegView seg={s} frames={frames} src={p.src} grade={p.grade} voiceVol={p.audio?.voiceVol ?? 1} />
          </Sequence>
        );
      })}
      </VideoLayer>

      {/* 카드는 화면 전체를 덮으므로 자막보다 먼저(아래) 그림 */}
      {p.beats.filter((b) => b.type === "card").map((b, i) => (
        <Sequence key={"c" + i} from={F(b.s)} durationInFrames={Math.max(1, F(b.e) - F(b.s))} name={"카드 " + (b as any).text?.slice(0, 6)}>
          <BeatView b={b} theme={p.theme} frames={Math.max(1, F(b.e) - F(b.s))} />
        </Sequence>
      ))}

      {p.topTitle ? (
        <Sequence from={F(p.topTitle.from ?? 0)} name="상단 제목"><TopTitle text={p.topTitle.text} theme={p.theme} from={p.topTitle.from ?? 0} beats={p.beats} /></Sequence>
      ) : null}

      {p.beats.filter((b) => b.type !== "card").map((b, i) => (
        <Sequence key={"b" + i} from={F(b.s)} durationInFrames={Math.max(1, F(b.e) - F(b.s))} name={`${b.type}`}>
          <BeatView b={b} theme={p.theme} frames={Math.max(1, F(b.e) - F(b.s))} />
        </Sequence>
      ))}

      {p.pages.map((pg, i) => (
        <Sequence key={"p" + i} from={F(pg.s)} durationInFrames={Math.max(1, F(pg.e) - F(pg.s))} name={"자막 " + pg.words.map((w) => w.t).join(" ").slice(0, 10)}>
          <Caption page={pg} theme={p.theme} dim={false} beats={p.beats} />
        </Sequence>
      ))}

      {p.progress ? <Progress theme={p.theme} /> : null}
      {p.footer ? <div style={{ position: "absolute", bottom: 40, left: 0, right: 0, textAlign: "center", color: "rgba(255,255,255,.85)", fontSize: 26, fontFamily: "sans-serif" }}>{p.footer}</div> : null}

      {(p.audio?.sfx ?? []).map((s, i) => (
        // 효과음은 길어야 1.2초 → 2초 뒤엔 내려서 미리보기 플레이어의 동시 소리 개수 한도를 넘지 않게
        <Sequence key={"x" + i} from={Math.max(0, F(s.at))} durationInFrames={F(2)} name="효과음"><Audio src={staticFile(s.src)} volume={s.vol ?? 0.5} /></Sequence>
      ))}
      {p.audio?.bgm ? <Bgm src={p.audio.bgm.src} vol={p.audio.bgm.vol ?? 0.08} total={durationInFrames} /> : null}
    </AbsoluteFill>
  );
};

export const defaultTalkProps: TalkProps = {
  src: "src.mp4", total: 3, segs: [{ from: 0, to: 3, at: 0 }], pages: [], beats: [],
  theme: { accent: "#FFE14D", accent2: "#FF5A36", ink: "#111111", paper: "#FFFFFF", capFont: "NotoSansKR", punchFont: "BlackHanSans", capSize: 70, capY: 0.73 },
};
