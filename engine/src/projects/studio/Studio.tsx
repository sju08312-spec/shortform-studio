// 숏폼 스튜디오 범용 컴포지션 — edit.json 하나로 컷·모션·전환·자막·소리를 합쳐 세로 영상으로 렌더
import React from "react";
import {
  AbsoluteFill, Audio, Easing, Img, interpolate, OffthreadVideo, Sequence, spring,
  staticFile, useCurrentFrame, useVideoConfig, CalculateMetadataFunction,
} from "remotion";
import type { Cut, EditProps, Motion, Sub, SubFx, Trans } from "./types";
import { resolveStyle } from "./presets";
import { useFont } from "./fonts";

const isVideo = (src: string) => /\.(mp4|mov|webm|m4v)$/i.test(src);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const calcStudioMetadata: CalculateMetadataFunction<EditProps> = ({ props }) => {
  const fps = props.fps ?? 30;
  const total = props.cuts.reduce((a, c) => a + c.dur, 0);
  return {
    fps,
    width: props.width ?? 1080,
    height: props.height ?? 1920,
    durationInFrames: Math.max(1, Math.round(total * fps)),
  };
};

// ───────── 화면 움직임 (컷 전체 동안)
const motionTransform = (m: Motion | undefined, p: number, frame: number, fps: number) => {
  const e = Easing.inOut(Easing.sin)(p);
  switch (m) {
    case "zoomIn": return `scale(${1.04 + 0.1 * e})`;
    case "zoomOut": return `scale(${1.14 - 0.1 * e})`;
    case "push": return `scale(${1 + 0.22 * Easing.in(Easing.quad)(p)})`;
    case "panL": return `scale(1.15) translateX(${40 - 80 * e}px)`;
    case "panR": return `scale(1.15) translateX(${-40 + 80 * e}px)`;
    case "panUp": return `scale(1.15) translateY(${60 - 120 * e}px)`;
    case "panDown": return `scale(1.15) translateY(${-60 + 120 * e}px)`;
    case "punch": {
      const s = spring({ frame, fps, config: { damping: 9, stiffness: 220, mass: 0.6 } });
      return `scale(${1.16 - 0.1 * s + 0.03 * e})`;
    }
    case "shake": {
      const t = frame / fps;
      return `scale(1.08) translate(${Math.sin(t * 7.1) * 6 + Math.sin(t * 13.3) * 3}px, ${Math.cos(t * 6.3) * 5 + Math.sin(t * 11.7) * 3}px) rotate(${Math.sin(t * 4.2) * 0.4}deg)`;
    }
    default: return "none";
  }
};

// ───────── 컷 한 개
const CutView: React.FC<{ cut: Cut; frames: number }> = ({ cut, frames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const td = Math.max(1, Math.round((cut.transDur ?? 0.25) * fps));
  const tp = interpolate(frame, [0, td], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const t: Trans = cut.transition ?? "cut";

  let wrap: React.CSSProperties = {};
  let flash: React.ReactNode = null;
  switch (t) {
    case "fade": wrap = { opacity: tp }; break;
    case "zoom": wrap = { transform: `scale(${1.35 - 0.35 * tp})` }; break;
    case "blur": wrap = { filter: `blur(${(1 - tp) * 28}px)` }; break;
    case "slideL": wrap = { transform: `translateX(${(1 - tp) * 1080}px)` }; break;
    case "slideUp": wrap = { transform: `translateY(${(1 - tp) * 1920}px)` }; break;
    case "white":
    case "black": {
      const op = interpolate(frame, [0, td], [1, 0], clamp);
      flash = <AbsoluteFill style={{ background: t === "white" ? "#FFFFFF" : "#000000", opacity: op }} />;
      break;
    }
  }

  const p = frames <= 1 ? 1 : frame / (frames - 1);
  const media: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", transform: motionTransform(cut.motion, p, frame, fps) };
  const vol = cut.volume ?? (cut.hasVoice ? 1 : 0);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill style={wrap}>
        {isVideo(cut.src)
          ? <OffthreadVideo src={staticFile(cut.src)} style={media} volume={vol} startFrom={Math.round((cut.trimStart ?? 0) * fps)} />
          : <Img src={staticFile(cut.src)} style={media} />}
      </AbsoluteFill>
      {flash}
      {cut.overlay ? <Overlay {...cut.overlay} /> : null}
    </AbsoluteFill>
  );
};

// ───────── 글자 테두리 (text-shadow 링, 브라우저마다 똑같이 나옴)
const strokeShadow = (color: string, w: number) => {
  const out: string[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    out.push(`${(Math.cos(a) * w).toFixed(1)}px ${(Math.sin(a) * w).toFixed(1)}px 0 ${color}`);
  }
  return out.join(",");
};

// *강조* 파싱
const parseEmph = (text: string) => {
  const parts: { s: string; em: boolean }[] = [];
  text.split(/(\*[^*]+\*)/g).forEach((p) => {
    if (!p) return;
    if (p.startsWith("*") && p.endsWith("*")) parts.push({ s: p.slice(1, -1), em: true });
    else parts.push({ s: p, em: false });
  });
  return parts;
};

// ───────── 자막 한 줄(또는 두 줄)
const Subtitle: React.FC<{ text: string; frames: number; styleProps: EditProps["style"] }> = ({ text, frames, styleProps }) => {
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const st = resolveStyle(styleProps);
  const fam = useFont(st.font);
  const fx: SubFx = st.effect;

  const s = spring({ frame, fps, config: { damping: 12, stiffness: 200, mass: 0.6 } });
  const outOp = interpolate(frame, [frames - 3, frames], [1, 0], clamp);
  let tf = "";
  let op = outOp;
  let filt: string | undefined;
  switch (fx) {
    case "pop": tf = `scale(${0.6 + 0.4 * s})`; break;
    case "rise": tf = `translateY(${(1 - s) * 50}px)`; op *= interpolate(frame, [0, 5], [0, 1], clamp); break;
    case "drop": tf = `translateY(${(1 - s) * -60}px)`; op *= interpolate(frame, [0, 5], [0, 1], clamp); break;
    case "grow": tf = `scale(${1.5 - 0.5 * s})`; op *= interpolate(frame, [0, 4], [0, 1], clamp); break;
    case "blurIn": filt = `blur(${interpolate(frame, [0, 8], [14, 0], clamp)}px)`; op *= interpolate(frame, [0, 8], [0, 1], clamp); break;
  }

  const textShadow = [
    st.stroke ? strokeShadow(st.stroke, st.strokeW) : "",
    st.shadow ? "0 4px 18px rgba(0,0,0,0.65), 0 2px 4px rgba(0,0,0,0.6)" : "",
  ].filter(Boolean).join(",") || undefined;

  const parts = parseEmph(text);
  let k = 0;
  const totalChars = parts.reduce((a, p) => a + [...p.s].length, 0);
  const typed = fx === "typing" ? Math.floor(interpolate(frame, [0, Math.min(frames * 0.6, totalChars * 1.6)], [0, totalChars], clamp)) : Infinity;

  const renderChars = (str: string, color: string) =>
    [...str].map((ch, i) => {
      const idx = k++;
      if (ch === "\n") return <br key={i} />;
      if (fx === "bounce") {
        const cs = spring({ frame: frame - idx * 1.5, fps, config: { damping: 9, stiffness: 220, mass: 0.5 } });
        return <span key={i} style={{ display: "inline-block", color, transform: `translateY(${(1 - cs) * 36}px) scale(${0.5 + 0.5 * cs})`, opacity: cs > 0.02 ? 1 : 0, whiteSpace: "pre" }}>{ch}</span>;
      }
      if (fx === "typing") return <span key={i} style={{ color, opacity: idx < typed ? 1 : 0 }}>{ch}</span>;
      return <span key={i} style={{ color }}>{ch}</span>;
    });

  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: st.y * height, display: "flex", justifyContent: "center", transform: "translateY(-50%)" }}>
      <div style={{
        maxWidth: 940, textAlign: "center", fontFamily: fam, fontWeight: st.weight, fontSize: st.size, lineHeight: 1.28,
        color: st.color, textShadow, transform: tf, opacity: op, filter: filt, wordBreak: "keep-all",
        background: st.box, padding: st.box ? "14px 30px 16px" : 0, borderRadius: st.box ? 18 : 0,
        boxShadow: st.box ? "0 8px 24px rgba(0,0,0,0.18)" : undefined,
      }}>
        {parts.map((p, i) => <React.Fragment key={i}>{renderChars(p.s, p.em ? st.accent : st.color)}</React.Fragment>)}
      </div>
    </div>
  );
};

// ───────── 컷 위 큰 글씨 (제품명·가격 등)
const Overlay: React.FC<NonNullable<Cut["overlay"]>> = ({ text, y = 0.2, size = 110, color = "#FFFFFF", stroke = "#111111", font = "BlackHanSans" }) => {
  const frame = useCurrentFrame();
  const { fps, height } = useVideoConfig();
  const fam = useFont(font);
  let k = 0;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: y * height, textAlign: "center", transform: "translateY(-50%)", fontFamily: fam, fontSize: size, lineHeight: 1.15, color, textShadow: strokeShadow(stroke, Math.max(6, size / 11)), wordBreak: "keep-all", padding: "0 60px" }}>
      {text.split("\n").map((line, li) => (
        <div key={li}>
          {[...line].map((ch, i) => {
            const s = spring({ frame: frame - 3 - k++ * 2, fps, config: { damping: 10, stiffness: 180, mass: 0.6 } });
            return <span key={i} style={{ display: "inline-block", whiteSpace: "pre", transform: `translateY(${(1 - s) * 40}px) scale(${0.4 + 0.6 * s})`, opacity: s > 0.01 ? 1 : 0 }}>{ch}</span>;
          })}
        </div>
      ))}
    </div>
  );
};

// ───────── 왼쪽 위 라벨 / 아래 고지 문구
const Label: React.FC<NonNullable<EditProps["label"]>> = ({ text, color = "#FF9FC8", textColor = "#4B3544" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fam = useFont("Jua");
  const s = spring({ frame, fps, config: { damping: 10, stiffness: 180 } });
  return (
    <div style={{ position: "absolute", left: 56, top: 150, transform: `scale(${s})`, transformOrigin: "left center", background: color, color: textColor, fontFamily: fam, fontSize: 46, padding: "10px 28px 12px", borderRadius: 999, boxShadow: "0 6px 18px rgba(0,0,0,0.15)" }}>
      {text}
    </div>
  );
};

const Footer: React.FC<{ text: string }> = ({ text }) => {
  const fam = useFont("NotoSansKR");
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 70, textAlign: "center", fontFamily: fam, fontWeight: 700, fontSize: 26, color: "rgba(255,255,255,0.92)", textShadow: "0 1px 3px rgba(0,0,0,0.85)" }}>
      {text}
    </div>
  );
};

// ───────── 소리: 나레이션·효과음·BGM(말 나올 때 자동으로 작아짐)
const useVoiceRanges = (p: EditProps, fps: number) => {
  const r: [number, number][] = [];
  (p.audio?.narration ?? []).forEach((n) => r.push([n.at * fps, (n.at + (n.dur ?? 2)) * fps]));
  let t = 0;
  p.cuts.forEach((c) => { if (c.hasVoice) r.push([t * fps, (t + c.dur) * fps]); t += c.dur; });
  return r;
};

const Bgm: React.FC<{ p: EditProps; total: number }> = ({ p, total }) => {
  const { fps } = useVideoConfig();
  const bgm = p.audio!.bgm!;
  const ranges = useVoiceRanges(p, fps);
  const vol = bgm.vol ?? 0.3, duck = bgm.duckTo ?? vol * 0.35, ramp = 8;
  const fadeOut = (bgm.fadeOut ?? 1.2) * fps;
  return (
    <Audio
      src={staticFile(bgm.src)}
      loop
      volume={(f) => {
        let w = 0;
        for (const [a, b] of ranges) {
          if (f >= a && f <= b) { w = 1; break; }
          const d = f < a ? a - f : f - b;
          w = Math.max(w, 1 - d / ramp);
        }
        const v = vol - (vol - duck) * Math.max(0, w);
        const fade = interpolate(f, [0, 6, total - fadeOut, total], [0, 1, 1, 0], clamp);
        return v * fade;
      }}
    />
  );
};

// ───────── 전체
export const Studio: React.FC<EditProps> = (p) => {
  const { fps, durationInFrames } = useVideoConfig();
  let acc = 0;
  const cutSeqs = p.cuts.map((c) => {
    const from = Math.round(acc * fps);
    acc += c.dur;
    const to = Math.round(acc * fps);
    return { c, from, frames: Math.max(1, to - from) };
  });

  const subs: Sub[] = p.subtitles && p.subtitles.length
    ? p.subtitles
    : (() => { let t = 0; return p.cuts.flatMap((c) => { const s = c.subtitle ? [{ text: c.subtitle, from: t, to: t + c.dur }] : []; t += c.dur; return s; }); })();

  return (
    <AbsoluteFill style={{ background: p.background ?? "#000000" }}>
      {cutSeqs.map(({ c, from, frames }) => (
        <Sequence key={c.id} from={from} durationInFrames={frames} name={c.id}>
          <CutView cut={c} frames={frames} />
        </Sequence>
      ))}
      {subs.map((s, i) => {
        const from = Math.round(s.from * fps), frames = Math.max(1, Math.round((s.to - s.from) * fps));
        return (
          <Sequence key={"s" + i} from={from} durationInFrames={frames} name={"자막 " + s.text.slice(0, 8)}>
            <Subtitle text={s.text} frames={frames} styleProps={p.style} />
          </Sequence>
        );
      })}
      {p.label ? <Label {...p.label} /> : null}
      {p.footer ? <Footer text={p.footer} /> : null}

      {(p.audio?.narration ?? []).map((n, i) => (
        <Sequence key={"n" + i} from={Math.round(n.at * fps)} name="나레이션"><Audio src={staticFile(n.src)} volume={n.vol ?? 1} /></Sequence>
      ))}
      {(p.audio?.sfx ?? []).map((n, i) => (
        <Sequence key={"x" + i} from={Math.round(n.at * fps)} name="효과음"><Audio src={staticFile(n.src)} volume={n.vol ?? 0.6} /></Sequence>
      ))}
      {p.audio?.bgm ? <Bgm p={p} total={durationInFrames} /> : null}
    </AbsoluteFill>
  );
};

export const defaultStudioProps: EditProps = {
  cuts: [{ id: "c01", src: "img/c01.png", dur: 3, motion: "zoomIn", subtitle: "edit.json 을 --props 로 넘겨 주세요" }],
};
