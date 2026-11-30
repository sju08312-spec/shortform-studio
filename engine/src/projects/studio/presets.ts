// 자막 디자인 프리셋 — edit.json 의 style.preset 이름. 개별 값(color 등)을 같이 쓰면 그 값이 이겨요.
import type { SubStyle } from "./types";

export const PRESETS: Record<string, SubStyle> = {
  // 이름          설명
  drama:        { font: "NanumMyeongjo", color: "#FFFFFF", accent: "#FFE9A8", shadow: true, size: 58, y: 0.8, effect: "rise" },             // 드라마 자막
  influencer:   { font: "BlackHanSans", color: "#FFFFFF", accent: "#FFE14D", stroke: "#111111", strokeW: 9, size: 80, y: 0.7, effect: "pop" }, // 인플루언서 자막
  info:         { font: "NotoSansKR", weight: 900, color: "#111111", accent: "#E8364F", box: "#FFFFFF", size: 58, y: 0.78, effect: "rise" },  // 정보 영상 자막
  tongtong:     { font: "Jua", color: "#FFFFFF", accent: "#FFE14D", stroke: "#FF5FA2", strokeW: 10, size: 88, y: 0.7, effect: "bounce" },    // 통통한 릴스 자막
  point:        { font: "DoHyeon", color: "#FFE14D", accent: "#FFFFFF", stroke: "#111111", strokeW: 9, size: 96, y: 0.66, effect: "grow" },   // 길쭉한 포인트 자막
  handwrite:    { font: "Gaegu", color: "#FFFFFF", accent: "#FFD1E3", stroke: "#3B2A33", strokeW: 8, size: 82, y: 0.72, effect: "typing" },  // 손글씨 섞인 자막
  emotion:      { font: "NanumMyeongjo", color: "#FFF6EA", accent: "#F2B8B5", shadow: true, size: 52, y: 0.82, effect: "blurIn" },          // 감성 명조 자막
  mintbox:      { font: "NotoSansKR", weight: 900, color: "#111111", accent: "#FFFFFF", box: "#3EE0B5", size: 60, y: 0.76, effect: "pop" },  // 민트 박스
  whiteoutline: { font: "NotoSansKR", weight: 900, color: "#FFFFFF", accent: "#FFE14D", stroke: "#000000", strokeW: 8, size: 66, y: 0.76, effect: "none" }, // 흰 글씨 테두리
  yellowvariety:{ font: "BlackHanSans", color: "#FFE14D", accent: "#FF4D4D", stroke: "#111111", strokeW: 10, size: 84, y: 0.7, effect: "bounce" }, // 노란 예능 자막
  blackbox:     { font: "NotoSansKR", weight: 900, color: "#FFFFFF", accent: "#FFE14D", box: "#111111", size: 58, y: 0.78, effect: "pop" },  // 검정 박스
  whitebox:     { font: "NotoSansKR", weight: 900, color: "#111111", accent: "#FF5FA2", box: "#FFFFFF", size: 58, y: 0.78, effect: "pop" },  // 흰 박스
  yellowbox:    { font: "NotoSansKR", weight: 900, color: "#111111", accent: "#E8364F", box: "#FFE14D", size: 58, y: 0.78, effect: "pop" },  // 노란 박스
  pinkbox:      { font: "NotoSansKR", weight: 900, color: "#FFFFFF", accent: "#FFF3A6", box: "#FF5FA2", size: 58, y: 0.78, effect: "pop" },  // 핑크 박스
};

export const resolveStyle = (s?: SubStyle): Required<Omit<SubStyle, "box" | "stroke" | "preset">> & Pick<SubStyle, "box" | "stroke"> => {
  const base = PRESETS[s?.preset ?? "whiteoutline"] ?? PRESETS.whiteoutline;
  const m = { ...base, ...(s ?? {}) };
  return {
    font: m.font ?? "NotoSansKR",
    color: m.color ?? "#FFFFFF",
    accent: m.accent ?? "#FFE14D",
    box: m.box,
    stroke: m.stroke,
    strokeW: m.strokeW ?? 8,
    y: m.y ?? 0.76,
    size: m.size ?? 64,
    effect: m.effect ?? "pop",
    weight: m.weight ?? 400,
    shadow: m.shadow ?? false,
  };
};
