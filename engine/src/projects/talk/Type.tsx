// 세련된 타이포 모션 — video-shotcraft 타이포 데모의 수법(같은 진행값 p 로 위치·흐림·투명도를 함께 움직이기,
// expo/quint-out 감속, 단어별 엇갈림, 마커 밑줄, 그라데이션 스윕, 외곽선→채우기)을 한글 자막·제목용으로 다시 만든 것.
// 통통 튀는 스프링·회전·두꺼운 테두리 대신 "흐림에서 떠오르는" 움직임과 부드러운 그림자를 쓴다.
import React from "react";
import { Easing, useCurrentFrame, useVideoConfig } from "remotion";
import type { Theme } from "./types";
import { useFont } from "../studio/fonts";

const c01 = (x: number) => Math.min(1, Math.max(0, x));
export const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1), // ≈ expo-out: 빠르게 들어와 길게 멈춤
  out: Easing.bezier(0.22, 1, 0.36, 1),   // ≈ quint-out: 조금 더 부드럽게
  smooth: Easing.bezier(0.65, 0, 0.35, 1),
  exit: Easing.bezier(0.7, 0, 0.84, 0),
};
export const ramp = (frame: number, start: number, dur: number, ease = EASE.snappy) => ease(c01((frame - start) / Math.max(1e-6, dur)));

// 부드러운 그림자 (두꺼운 테두리 대신) — 밝은 배경 위에서도 읽히게 두 겹
export const softShadow = (strong = 1) => `0 ${2 * strong}px ${6 * strong}px rgba(0,0,0,.45), 0 ${6 * strong}px ${26 * strong}px rgba(0,0,0,.45)`;

export type TitleFx = "blur" | "marker" | "sweep" | "outline" | "mask" | "zoom";

// "*강조*" 를 조각으로
const parts = (line: string) => line.split(/(\*[^*]+\*)/g).filter(Boolean).map((x) => ({ t: x.replace(/^\*|\*$/g, ""), em: x.startsWith("*") }));

// 마커 밑줄 (굵기가 변하는 붓펜 획, 왼쪽→오른쪽으로 그려짐)
const markerPath = (len: number) => {
  const N = 28, top: string[] = [], bot: string[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = t * len;
    const mid = 18 - t * 7 + Math.sin(t * Math.PI * 1.6 + 0.4) * 2.4;
    const w = Math.max(3, 15 + Math.sin(t * Math.PI) * 6 - Math.max(0, t - 0.86) * 46 - Math.max(0, 0.06 - t) * 70);
    top.push(`${x.toFixed(1)},${(mid - w / 2).toFixed(1)}`); bot.push(`${x.toFixed(1)},${(mid + w / 2).toFixed(1)}`);
  }
  return `M${top.join("L")}L${bot.reverse().join("L")}Z`;
};

const Marker: React.FC<{ p: number; color: string }> = ({ p, color }) => {
  const id = "mk" + React.useId().replace(/[^a-zA-Z0-9]/g, "");   // 여러 개가 같이 나와도 서로 안 섞이게
  return (
    <svg viewBox="0 0 300 40" preserveAspectRatio="none" style={{ position: "absolute", left: "-4%", width: "108%", bottom: "-0.22em", height: "0.42em", overflow: "visible", zIndex: -1 }}>
      <clipPath id={id}><rect x={0} y={-10} width={p * 306} height={60} /></clipPath>
      <path d={markerPath(300)} fill={color} opacity={0.92} clipPath={`url(#${id})`} />
    </svg>
  );
};

// 큰 제목 한 덩어리 (훅·키워드·title 비트 공용). frame 0 = 등장 시작
export const TitleText: React.FC<{
  text: string; fx?: TitleFx; theme: Theme; size?: number; frames: number; sub?: string; align?: "center" | "left"; delay?: number;
}> = ({ text, fx = "blur", theme, size = 118, frames, sub, align = "center", delay = 0 }) => {
  const f = useCurrentFrame() - delay;
  const fam = useFont(theme.punchFont);
  const subFam = useFont(theme.capFont);
  const lines = text.split("\n");
  const out = 1 - ramp(f, frames - delay - 7, 7, EASE.exit);   // 사라질 때: 살짝 위로 + 흐려짐
  const accent = theme.accent;
  let wi = 0;
  const lineEls = lines.map((ln, li) => {
    const ps = parts(ln);
    return (
      <div key={li} style={{ overflow: fx === "mask" ? "hidden" : "visible", paddingBottom: fx === "mask" ? "0.08em" : 0 }}>
        {fx === "mask" ? (() => {
          const p = ramp(f, 2 + li * 5, 20, EASE.snappy);
          return <div style={{ transform: `translateY(${(1 - p) * 105}%)` }}>{ps.map((x, i) => <span key={i} style={{ color: x.em ? accent : undefined }}>{x.t}</span>)}</div>;
        })() : ps.map((x, pi) => {
          // 단어 단위로 엇갈려 등장 (강조 조각은 한 덩어리)
          const words = x.em ? [x.t] : x.t.split(/(\s+)/).filter((w) => w.length);
          return words.map((w, i) => {
            if (/^\s+$/.test(w)) return <span key={`${pi}-${i}`}>{w}</span>;
            const k = wi++;
            const start = 3 + k * 3.2 + (x.em ? 4 : 0);
            const dur = x.em ? 26 : 20;
            const p = ramp(f, start, dur, EASE.out);
            let tf = `translateY(${((1 - p) * 0.5 * size).toFixed(1)}px)`;
            let blur = (1 - p) * 16;
            if (fx === "zoom" && k === 0) { const z = ramp(f, 0, 24, EASE.snappy); tf = `scale(${(2.3 - 1.3 * z).toFixed(3)})`; blur = (1 - z) * 10; }
            const style: React.CSSProperties = { display: "inline-block", position: "relative", whiteSpace: "pre", opacity: fx === "zoom" && k === 0 ? 1 : p, transform: tf, filter: blur > 0.2 ? `blur(${blur.toFixed(1)}px)` : undefined, transformOrigin: "50% 60%" };
            if (x.em && fx === "sweep") {
              const s = ramp(f, start + dur * 0.4, 22, EASE.smooth);
              Object.assign(style, { backgroundImage: `linear-gradient(92deg, ${accent} 0%, ${theme.accent2} 45%, #ffffff 50%, rgba(255,255,255,.85) 100%)`, backgroundSize: "220% 100%", backgroundPosition: `${(100 - s * 100).toFixed(1)}% 0`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", textShadow: "none" });
            } else if (fx === "outline" && (x.em || lines.length === 1)) {
              const s = ramp(f, start + dur * 0.5, 18, EASE.smooth);
              Object.assign(style, { color: "transparent", WebkitTextStroke: `3px ${x.em ? accent : "#fff"}`, backgroundImage: `linear-gradient(90deg, ${x.em ? accent : "#fff"} ${s * 100}%, transparent ${s * 100}%)`, WebkitBackgroundClip: "text", backgroundClip: "text", textShadow: "none" });
            } else if (x.em) style.color = accent;
            return (
              <span key={`${pi}-${i}`} style={style}>{w}
                {x.em && fx === "marker" ? <Marker p={ramp(f, start + dur * 0.6, 12, EASE.out)} color={accent} /> : null}
              </span>
            );
          });
        })}
      </div>
    );
  });
  const subP = ramp(f, 0, 16, EASE.out);
  return (
    <div style={{ textAlign: align, opacity: out, transform: `translateY(${(1 - out) * -24}px)`, filter: out < 0.98 ? `blur(${((1 - out) * 8).toFixed(1)}px)` : undefined }}>
      {sub ? (
        <div style={{ display: "inline-block", fontFamily: subFam, fontWeight: 700, fontSize: Math.round(size * 0.3), letterSpacing: "0.02em", color: "#fff", background: "rgba(0,0,0,.55)", padding: "6px 18px 8px", borderRadius: 999, marginBottom: 18, opacity: subP, transform: `translateY(${(1 - subP) * 14}px)` }}>{sub}</div>
      ) : null}
      <div style={{ fontFamily: fam, fontWeight: 800, fontSize: size, lineHeight: 1.12, letterSpacing: "-0.03em", color: "#fff", textShadow: softShadow(size / 110), wordBreak: "keep-all" }}>
        {lineEls}
      </div>
    </div>
  );
};
