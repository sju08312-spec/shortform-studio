// 토킹헤드 숏폼 자동 편집 컴포지션 — talk.json 하나로
// 점프컷·펀치인 줌 / 단어 하이라이트 자막 / 훅·키워드·카드·리스트·숫자·VS·CTA 모션그래픽 / 효과음·BGM 덕킹 / 진행막대
import React from "react";
import {
  AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, spring, staticFile,
  useCurrentFrame, useVideoConfig, CalculateMetadataFunction,
} from "remotion";
import type { Beat, Mark, Page, Seg, TalkProps, Theme } from "./types";
import { useFont } from "../studio/fonts";
import { EASE, ramp, softShadow, TitleText } from "./Type";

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
function segGroups(segs: Seg[]): Seg[][] {
  const out: Seg[][] = [];
  for (const s of segs) {
    if (s.cont && out.length) out[out.length - 1].push(s);
    else out.push([s]);
  }
  return out;
}

type ZoomAt = { f: number; z: number; ox?: number; oy?: number };

const SegView: React.FC<{ seg: Seg; frames: number; src: string; grade?: string; voiceVol: number; zooms?: ZoomAt[]; driftAmt?: number }> = ({ seg, frames, src, grade, voiceVol, zooms, driftAmt = 0.025 }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cur = zooms && zooms.length > 1 ? [...zooms].reverse().find((x) => f >= x.f) ?? zooms[0] : undefined;
  const z = cur ? cur.z : seg.zoom ?? 1;
  const drift = interpolate(f, [0, frames], [0, driftAmt], clamp); // 구간 안에서 아주 천천히 다가감 (theme.drift: 0 이면 고정)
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
  if (seg.trans === "soft") {
    // 부드러운 점프컷: 0.35초 동안 살짝 크게 + 살짝 흐림 → 제자리 (소리는 그대로)
    const p = interpolate(f, [0, 10], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
    scale *= 1 + 0.035 * (1 - p);
    blur = (1 - p) * 4;
  }
  if (seg.trans === "glide") {
    // 단락 전환: 0.5초 동안 옆에서 미끄러져 들어오며 흐림이 풀림 (whip 의 느린 버전)
    const p = interpolate(f, [0, 15], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
    extra = ` translateX(${(1 - p) * 90}px)`;
    scale *= 1 + 0.06 * (1 - p);
    blur = (1 - p) * 10;
  }
  const flash = seg.trans === "flash" ? interpolate(f, [0, 5], [0.85, 0], clamp) : 0;
  const ox = ((cur?.ox ?? seg.ox) ?? 0.5) * 100, oy = ((cur?.oy ?? seg.oy) ?? 0.32) * 100;
  const n = frames;
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: "#000" }}>
      <OffthreadVideo
        src={staticFile(src)}
        startFrom={Math.round(seg.from * fps)}
        muted={voiceVol === 0}
        volume={(i) => voiceVol * interpolate(i, [0, 1, n - 1, n], [seg.cont ? 1 : 0.35, 1, 1, seg.contNext ? 1 : 0.35], clamp)}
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
  const clean = theme.capLook === "clean";
  const s0 = useSpring(0, { damping: 13, stiffness: 260, mass: 0.5 });
  const s = clean ? 1 : s0;   // clean: 줄 전체가 튀지 않고, 단어가 흐림에서 떠오름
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
        if (cs === "emblock") { color = em ? theme.ink : theme.capColor ?? "#FFFFFF"; bg = em ? theme.accent : "transparent"; }   // 강조 단어만 색 블록
        const pop = clean ? 1 : active && cs !== "plain" ? interpolate(t - w.s, [0, 0.08], [cs === "single" ? 1.35 : 1.12, 1], clamp) : 1;
        // clean: 단어마다 0.035초씩 엇갈려 아래에서 흐림→선명 (같은 진행값으로 위치·흐림·투명도)
        const ep = clean ? EASE.out(Math.min(1, Math.max(0, (t - page.s - i * 0.035) / 0.32))) : 1;
        const op = (cs === "karaoke" && !said ? 0.45 : 1) * ep;
        const size = theme.capSize * (em ? 1.08 : 1) * (cs === "single" ? 1.55 : 1);
        return (
          <span key={i} style={{
            fontFamily: fam, fontWeight: theme.capWeight ?? (clean ? 700 : 900), fontSize: size, lineHeight: 1.18,
            letterSpacing: clean ? "-0.025em" : undefined,
            color, padding: clean ? "2px 10px 5px" : "2px 12px 6px", borderRadius: clean ? 10 : 14, background: bg,
            textShadow: bg !== "transparent" || lineBox ? "none" : clean ? softShadow(0.8) : ring(theme.capStroke ?? "#000", cs === "single" ? 10 : 7) + ",0 6px 14px rgba(0,0,0,.45)",
            transform: `translateY(${((1 - ep) * 22).toFixed(1)}px) scale(${pop})`, filter: ep < 0.99 ? `blur(${((1 - ep) * 7).toFixed(1)}px)` : undefined,
            display: "inline-block", opacity: op, whiteSpace: "pre",
          }}>{w.t}</span>
        );
      })}
      </div>
    </div>
  );
};

// ───────── 모션그래픽 비트들
const HookBeat: React.FC<{ b: Extract<Beat, { type: "hook" }>; theme: Theme; frames: number }> = ({ b, theme, frames }) => {
  if (theme.motion === "clean") {
    // 마지막 줄을 강조색으로 (기존 훅과 같은 규칙) — 이미 *강조*가 있으면 그대로
    const ls = b.text.split("\n");
    const txt = /\*/.test(b.text) ? b.text : ls.map((l, i) => i === ls.length - 1 && ls.length > 1 ? `*${l}*` : l).join("\n");
    return <div style={{ position: "absolute", left: 50, right: 50, top: gy(theme) }}><TitleText text={txt} sub={b.sub} fx={theme.titleFx ?? "blur"} theme={theme} size={124} frames={frames} /></div>;
  }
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
  const { height: H } = useVideoConfig();
  if (theme.motion === "clean") {
    const txt = /\*/.test(b.text) ? b.text : `*${b.text}*`;
    return <div style={{ position: "absolute", left: 40, right: 40, top: (b.y ?? (theme.gfxY ?? 0.45) + 0.06) * H, transform: "translateY(-50%)" }}><TitleText text={txt} fx={theme.titleFx === "marker" || theme.titleFx === "sweep" ? theme.titleFx : "blur"} theme={{ ...theme, accent: b.color ?? theme.accent }} size={b.size ?? 140} frames={frames} /></div>;
  }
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
  const outP = (b as { noOut?: boolean }).noOut ? 0 : interpolate(f, [frames - 6, frames], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });   // noOut: 닫지 않고 그 화면으로 끝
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
    case "media": return <MediaBeat b={b} frames={frames} />;
    case "title": return <TitleBeat b={b} theme={theme} frames={frames} />;
    case "bubble": return <BubbleBeat b={b} theme={theme} frames={frames} />;
  }
};

// ───────── 말풍선 (대사·속마음) — 두꺼운 테두리 없이 흰 풍선 + 부드러운 그림자, 꼬리 쪽에서 살짝 커지며 떠오름
const BubbleBeat: React.FC<{ b: Extract<Beat, { type: "bubble" }>; theme: Theme; frames: number }> = ({ b, theme, frames }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const fam = useFont(theme.capFont);
  const p = ramp(f, 0, 12, EASE.snappy);
  const out = 1 - ramp(f, frames - 7, 7, EASE.exit);
  const side = b.side ?? "left";
  const think = b.kind === "think";
  const bg = b.color ?? "#FFFFFF", ink = b.ink ?? "#111111";
  const size = b.size ?? 62;
  const parts = b.text.split(/(\*[^*]+\*)/g).filter(Boolean);
  // 꼬리 끝(말한 사람 쪽)을 기준점으로 커짐
  const origin = side === "left" ? "12% 100%" : "88% 100%";
  return (
    <div style={{ position: "absolute", left: (b.x ?? (side === "left" ? 0.36 : 0.64)) * width, top: (b.y ?? 0.3) * height,
      transform: `translate(-50%, -100%) translateY(${(1 - p) * 26 - (1 - out) * 14}px) scale(${0.86 + 0.14 * p})`, transformOrigin: origin,
      opacity: p * out, filter: `blur(${((1 - p) * 6).toFixed(2)}px)`, maxWidth: width * 0.72 }}>
      {b.who ? <div style={{ fontFamily: fam, fontWeight: 700, fontSize: size * 0.5, color: "#fff", textShadow: softShadow(0.7), margin: side === "left" ? "0 0 8px 18px" : "0 18px 8px 0", textAlign: side === "left" ? "left" : "right" }}>{b.who}</div> : null}
      <div style={{ position: "relative", background: bg, color: ink, fontFamily: fam, fontWeight: theme.capWeight ?? 700, fontSize: size, lineHeight: 1.3,
        padding: "22px 34px 26px", borderRadius: think ? 999 : 36, boxShadow: "0 10px 30px rgba(0,0,0,.28), 0 2px 6px rgba(0,0,0,.2)", wordBreak: "keep-all", whiteSpace: "pre-wrap", textAlign: "center" }}>
        {parts.map((x, i) => x.startsWith("*")
          ? <span key={i} style={{ background: theme.accent, color: theme.ink, borderRadius: 8, padding: "0 8px" }}>{x.slice(1, -1)}</span>
          : <span key={i}>{x}</span>)}
        {think ? (
          // 속마음: 꼬리 대신 작은 동그라미 두 개
          <>
            <div style={{ position: "absolute", bottom: -26, [side]: 40, width: 26, height: 26, borderRadius: 99, background: bg, boxShadow: "0 6px 14px rgba(0,0,0,.22)" } as React.CSSProperties} />
            <div style={{ position: "absolute", bottom: -48, [side]: 22, width: 14, height: 14, borderRadius: 99, background: bg, boxShadow: "0 4px 10px rgba(0,0,0,.22)" } as React.CSSProperties} />
          </>
        ) : (
          <svg width="52" height="40" viewBox="0 0 52 40" style={{ position: "absolute", bottom: -34, [side]: 34, transform: side === "right" ? "scaleX(-1)" : undefined, filter: "drop-shadow(0 6px 6px rgba(0,0,0,.18))" } as React.CSSProperties}>
            <path d="M2 0 L50 0 Q26 10 6 40 Q16 14 2 0 Z" fill={bg} />
          </svg>
        )}
      </div>
    </div>
  );
};

// ───────── 큰 제목 (세련된 타이포 모션)
const TitleBeat: React.FC<{ b: Extract<Beat, { type: "title" }>; theme: Theme; frames: number }> = ({ b, theme, frames }) => {
  const { height } = useVideoConfig();
  const f = useCurrentFrame();
  const dim = b.dim ? Math.min(ramp(f, 0, 8, EASE.out), 1 - ramp(f, frames - 7, 7, EASE.exit)) : 0;
  return (
    <>
      {dim > 0 ? <div style={{ position: "absolute", inset: 0, background: `rgba(0,0,0,${(0.45 * dim).toFixed(3)})` }} /> : null}
      <div style={{ position: "absolute", left: 50, right: 50, top: (b.y ?? (theme.gfxY ?? 0.45)) * height, transform: "translateY(-30%)" }}>
        <TitleText text={b.text} sub={b.sub} fx={b.fx ?? theme.titleFx ?? "blur"} theme={theme} size={b.size ?? (b.text.replace(/\*/g, "").length > 14 ? 104 : 124)} frames={frames} />
      </div>
    </>
  );
};

// ───────── 자료 넣기: 캡처·영상·이미지·스킬 효과 (full = 화면 전체 / top = 위쪽 자료 칸 / pip = 자료 가득 + 얼굴 동그라미)
type MediaB = Extract<Beat, { type: "media" }>;
const isVid = (f: string) => /\.(mp4|webm|mov)$/i.test(f);

// 형광펜·동그라미·밑줄·네모·화살표 — 자료 위에 손으로 그리듯 등장 (좌표는 자료 칸 기준 0~1)
const Marks: React.FC<{ marks: Mark[] }> = ({ marks }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>
      {marks.map((m, i) => {
        const p = interpolate(f, [(m.at ?? 0.4) * fps, (m.at ?? 0.4) * fps + 9], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
        if (p <= 0) return null;
        const X = m.x * 1000, Y = m.y * 1000, W = (m.w ?? 0.3) * 1000, H = (m.h ?? 0.08) * 1000;
        const col = m.color ?? (m.kind === "highlight" ? "#FFE14D" : "#FF3B30");
        const line = { fill: "none", stroke: col, strokeWidth: 9, strokeLinecap: "round" as const, vectorEffect: "non-scaling-stroke" as const, pathLength: 1, strokeDasharray: 1, strokeDashoffset: 1 - p };
        if (m.kind === "highlight") return <rect key={i} x={X - W / 2} y={Y - H / 2} width={W * p} height={H} fill={col} opacity={0.42} style={{ mixBlendMode: "multiply" }} />;
        if (m.kind === "circle") return <ellipse key={i} cx={X} cy={Y} rx={W / 2} ry={H / 2} {...line} transform={`rotate(-4 ${X} ${Y})`} />;
        // 네모: 선을 그려 나가는 방식은 늘어난 좌표계에서 끝이 안 닫히고 끊겨 보여서 → 처음부터 닫힌 네모가 살짝 커지며 나타남
        if (m.kind === "box") return <rect key={i} x={X - W / 2} y={Y - H / 2} width={W} height={H} rx={10} fill="none" stroke={col} strokeWidth={7} strokeLinejoin="round" vectorEffect="non-scaling-stroke" opacity={p} transform={`translate(${X} ${Y}) scale(${1.06 - 0.06 * p}) translate(${-X} ${-Y})`} />;
        if (m.kind === "underline") return <path key={i} d={`M ${X - W / 2} ${Y} Q ${X} ${Y + 12} ${X + W / 2} ${Y - 4}`} {...line} />;
        // arrow: 오른쪽 아래에서 (x,y)를 가리킴
        return <path key={i} d={`M ${X + 170} ${Y + 170} L ${X + 18} ${Y + 18} M ${X + 18} ${Y + 18} L ${X + 80} ${Y + 22} M ${X + 18} ${Y + 18} L ${X + 22} ${Y + 80}`} {...line} />;
      })}
    </svg>
  );
};

const MediaInner: React.FC<{ b: MediaB; frames: number }> = ({ b, frames }) => {
  const f = useCurrentFrame();
  const vid = isVid(b.file);
  const [z0, z1] = b.zoom ?? (vid || b.scroll ? [1, 1] : [1, 1.06]);
  const z = interpolate(f, [0, frames], [z0, z1], clamp);
  const [fx, fy] = b.focus ?? [0.5, 0.4];
  // 위쪽 칸·틀 안에서는 캡처의 윗부분부터 꽉 차게 (세로로 긴 캡처가 작게 보이지 않게)
  const fit = b.fit ?? "cover";
  const posY = b.scroll ? interpolate(f, [frames * 0.12, frames * 0.88], [0, 100], { ...clamp, easing: Easing.inOut(Easing.quad) }) : (b.mode === "top" || b.frame ? 0 : 50);
  const style: React.CSSProperties = { width: "100%", height: "100%", objectFit: b.scroll ? "cover" : fit, objectPosition: `50% ${posY}%`, display: "block" };
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <div style={{ position: "absolute", inset: 0, transform: `scale(${z})`, transformOrigin: `${fx * 100}% ${fy * 100}%` }}>
        {vid ? <OffthreadVideo src={staticFile(b.file)} muted={!b.vol} volume={b.vol ?? 0} style={style} /> : <Img src={staticFile(b.file)} style={style} />}
        {b.marks?.length ? <Marks marks={b.marks} /> : null}
      </div>
    </div>
  );
};

// 휴대폰·브라우저 틀
const Framed: React.FC<{ kind?: "phone" | "browser"; children: React.ReactNode }> = ({ kind, children }) => {
  if (kind === "phone") return (
    <div style={{ position: "absolute", top: "4%", bottom: "4%", left: "50%", aspectRatio: "9 / 19.5", transform: "translateX(-50%)", background: "#0d0d0d", borderRadius: 64, padding: 16, boxShadow: "0 30px 80px rgba(0,0,0,.45)" }}>
      <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 50, overflow: "hidden", background: "#fff" }}>{children}
        <div style={{ position: "absolute", top: 14, left: "50%", width: 120, height: 34, borderRadius: 20, transform: "translateX(-50%)", background: "#0d0d0d" }} /></div>
    </div>
  );
  if (kind === "browser") return (
    <div style={{ position: "absolute", top: "5%", bottom: "5%", left: "4%", right: "4%", background: "#fff", borderRadius: 26, overflow: "hidden", boxShadow: "0 30px 80px rgba(0,0,0,.45)", display: "flex", flexDirection: "column" }}>
      <div style={{ height: 58, background: "#EDEDED", display: "flex", alignItems: "center", gap: 12, padding: "0 22px", flex: "none" }}>
        {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <span key={c} style={{ width: 18, height: 18, borderRadius: 9, background: c }} />)}
        <span style={{ flex: 1, height: 30, marginLeft: 14, borderRadius: 15, background: "#fff" }} />
      </div>
      <div style={{ position: "relative", flex: 1 }}>{children}</div>
    </div>
  );
  return <>{children}</>;
};

const Credit: React.FC<{ text?: string }> = ({ text }) => text ? (
  <div style={{ position: "absolute", right: 22, bottom: 16, fontFamily: "sans-serif", fontSize: 24, color: "#fff", background: "rgba(0,0,0,.55)", padding: "3px 12px", borderRadius: 8 }}>출처: {text}</div>
) : null;

const MediaBeat: React.FC<{ b: MediaB; frames: number }> = ({ b, frames }) => {
  const f = useCurrentFrame();
  const { height } = useVideoConfig();
  const inP = interpolate(f, [0, 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const outP = interpolate(f, [frames - 5, frames], [1, 0], clamp);
  const body = <Framed kind={b.frame}><MediaInner b={b} frames={frames} /></Framed>;
  if (b.mode === "top") {
    return (
      <div style={{ position: "absolute", left: 48, right: 48, top: 70, height: (b.h ?? 0.33) * height, borderRadius: 34, overflow: "hidden",
        background: b.bg ?? (b.frame ? "#F3F1EC" : "#111"), opacity: inP * outP, transform: `translateY(${(1 - inP) * -30}px) scale(${0.94 + 0.06 * inP})`,
        boxShadow: "0 24px 60px rgba(0,0,0,.35)" }}>{body}<Credit text={b.credit} /></div>
    );
  }
  return (
    <AbsoluteFill style={{ background: b.bg ?? (b.frame ? "#F3F1EC" : "#000"), opacity: b.mode === "pip" ? outP : inP * outP, transform: `scale(${1.05 - 0.05 * inP})` }}>
      {body}<Credit text={b.credit} />
    </AbsoluteFill>
  );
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
const LIFT_TYPES = new Set(["list", "versus", "number", "cta", "hook", "keyword", "title"]);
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
    // split 과 위쪽 자료 칸(media top)이 나올 땐 영상을 아래로 내려 얼굴이 가려지지 않게
    if (b.type !== "split" && !(b.type === "media" && b.mode === "top")) continue;
    const a = Math.min(1, Math.max(0, (t - b.s) / SPLIT_RAMP));
    const c = Math.min(1, Math.max(0, (b.e - t) / SPLIT_RAMP));
    v = Math.max(v, Math.min(a, c));
  }
  return Easing.inOut(Easing.cubic)(v);
};

// 자료 + 얼굴 동그라미(pip): 자료가 화면을 채우는 동안 내 영상은 오른쪽 동그라미로 줄어듦
const pipAmount = (t: number, beats: Beat[]) => {
  let v = 0;
  for (const b of beats) {
    if (!(b.type === "media" && b.mode === "pip")) continue;
    const a = Math.min(1, Math.max(0, (t - b.s) / SPLIT_RAMP));
    const c = Math.min(1, Math.max(0, (b.e - t) / SPLIT_RAMP));
    v = Math.max(v, Math.min(a, c));
  }
  return Easing.inOut(Easing.cubic)(v);
};

const VideoLayer: React.FC<{ p: TalkProps; children: React.ReactNode }> = ({ p, children }) => {
  const f = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = f / fps;
  const pq = pipAmount(t, p.beats);
  const inner = <LiftSplit p={p} t={t} damp={1 - pq}>{children}</LiftSplit>;
  if (pq <= 0) return inner;
  // 얼굴(ox,oy) 이 동그라미 중심(cx,cy)으로 오도록 줄이고 옮긴 뒤 원으로 잘라냄
  const D = 400, cx = width - 60 - D / 2, cy = (p.theme.pipY ?? 0.6) * height;
  // oy 는 보통 눈높이 → 얼굴 전체(이마~턱)가 원 안에 오도록 조금 아래를 중심으로
  const fx = (p.segs[0]?.ox ?? 0.5) * width, fy = ((p.segs[0]?.oy ?? 0.3) + 0.07) * height;
  const S = 1 + ((p.theme.pipScale ?? 0.5) - 1) * pq;
  const X = fx + (cx - fx) * pq, Y = fy + (cy - fy) * pq, R = 2300 + (D / 2 - 2300) * pq;
  return (
    <>
      <AbsoluteFill style={{ clipPath: `circle(${R}px at ${X}px ${Y}px)` }}>
        <AbsoluteFill style={{ transform: `translate(${(cx - fx) * pq}px, ${(cy - fy) * pq}px) scale(${S})`, transformOrigin: `${fx}px ${fy}px` }}>{inner}</AbsoluteFill>
      </AbsoluteFill>
      <div style={{ position: "absolute", left: X - R, top: Y - R, width: R * 2, height: R * 2, borderRadius: "50%", border: "10px solid #fff", boxShadow: "0 18px 50px rgba(0,0,0,.35)", opacity: pq, pointerEvents: "none" }} />
    </>
  );
};

// 리프트(그래픽 나올 때 위로) · 위아래 나누기(split) — 자료 동그라미(pip) 중엔 꺼짐(damp)
const LiftSplit: React.FC<{ p: TalkProps; t: number; damp: number; children: React.ReactNode }> = ({ p, t, damp, children }) => {
  const { height } = useVideoConfig();
  const ramp = 0.3;
  const q = splitAmount(t, p.beats) * damp;
  const L = p.theme.lift ?? 0;
  let v = 0;
  if (L) {
    for (const [s, e] of liftRanges(p.beats)) {
      const a = Math.min(1, Math.max(0, (t - s + ramp) / ramp));
      const b = Math.min(1, Math.max(0, (e - t + ramp * 0.3) / ramp));
      v = Math.max(v, Math.min(a, b));
    }
  }
  const k = Easing.inOut(Easing.cubic)(v) * (1 - q) * damp;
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
      {/* 자료 + 얼굴 동그라미(pip): 자료는 영상 아래에 깔고, 영상이 동그라미로 줄어들며 드러남 */}
      {p.beats.filter((b) => b.type === "media" && b.mode === "pip").map((b, i) => (
        <Sequence key={"pip" + i} from={F(b.s)} durationInFrames={Math.max(1, F(b.e) - F(b.s))} name="자료(얼굴 동그라미)">
          <BeatView b={b} theme={p.theme} frames={Math.max(1, F(b.e) - F(b.s))} />
        </Sequence>
      ))}
      <VideoLayer p={p}>
      {segGroups(p.segs).map((g, i) => {
        // 소리가 이어진 조각(확대만 바뀜)은 영상 하나로 묶고, 다음 컷 영상은 미리 불러 둠 → 컷마다 검게 깜박이지 않음
        const s0 = g[0], sN = g[g.length - 1];
        const from = F(s0.at);
        const frames = Math.max(1, F(sN.at + (sN.to - sN.from)) - from);
        const seg = { ...s0, to: sN.to, contNext: sN.contNext };
        const zooms = g.map((x) => ({ f: F(x.at) - from, z: x.zoom ?? 1, ox: x.ox, oy: x.oy }));
        return (
          <Sequence key={"v" + i} from={from} durationInFrames={frames} premountFor={30} name={`구간 ${i + 1}`}>
            <SegView seg={seg} frames={frames} src={p.src} grade={p.grade} voiceVol={p.audio?.voice ? 0 : p.audio?.voiceVol ?? 1} zooms={zooms} driftAmt={(p.theme as { drift?: number }).drift ?? 0.025} />
          </Sequence>
        );
      })}
      </VideoLayer>

      {/* 카드는 화면 전체를 덮으므로 자막보다 먼저(아래) 그림 */}
      {p.beats.filter((b) => b.type === "card" || (b.type === "media" && b.mode === "full") || (b.type === "media" && !b.mode)).map((b, i) => (
        <Sequence key={"c" + i} from={F(b.s)} durationInFrames={Math.max(1, F(b.e) - F(b.s))} name={"카드 " + (b as any).text?.slice(0, 6)}>
          <BeatView b={b} theme={p.theme} frames={Math.max(1, F(b.e) - F(b.s))} />
        </Sequence>
      ))}

      {p.topTitle ? (
        <Sequence from={F(p.topTitle.from ?? 0)} name="상단 제목"><TopTitle text={p.topTitle.text} theme={p.theme} from={p.topTitle.from ?? 0} beats={p.beats} /></Sequence>
      ) : null}

      {p.beats.filter((b) => b.type !== "card" && !(b.type === "media" && b.mode !== "top")).map((b, i) => (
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

      {/* 목소리: build_talk.py 가 원본에서 정확히 잘라 이어 붙인 한 줄 음성 (컷 영상 소리는 끔 → 밀림·메아리 없음) */}
      {p.audio?.voice ? <Audio src={staticFile(p.audio.voice)} volume={p.audio.voiceVol ?? 1} /> : null}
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
