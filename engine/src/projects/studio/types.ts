// 숏폼 스튜디오 — edit.json 형식 (프로젝트 폴더 하나 = edit.json 하나)
// 경로(src)는 모두 프로젝트 폴더 기준 상대 경로. 렌더할 때 --public-dir=<프로젝트 폴더> 로 넘김.

export type Motion =
  | "none" | "zoomIn" | "zoomOut" | "push" | "panL" | "panR" | "panUp" | "panDown" | "punch" | "shake";
export type Trans = "cut" | "fade" | "white" | "black" | "zoom" | "blur" | "slideL" | "slideUp";
export type SubFx = "none" | "pop" | "rise" | "drop" | "typing" | "bounce" | "grow" | "blurIn";
export type FontKey =
  | "NotoSansKR" | "BlackHanSans" | "Jua" | "DoHyeon" | "NanumMyeongjo" | "Gaegu"
  | "NanumPenScript" | "GowunDodum" | "Sunflower" | "SongMyung"
  // 2026-11-30 세련된 글꼴 (구글 폰트, 상업적 무료 OFL)
  | "IBMPlexSansKR" | "GothicA1" | "Hahmlet" | "GowunBatang" | "NotoSerifKR" | "GasoekOne" | "BagelFatOne" | "Orbit"
  // 내려받은 글꼴 (숏폼스튜디오/글꼴 → 프로젝트 fonts/)
  | "Pretendard" | "SUIT" | "WantedSans";

export type Cut = {
  id: string;
  src: string;            // img/c01.png 또는 clips/c01.mp4
  dur: number;            // 초
  motion?: Motion;
  transition?: Trans;     // 이 컷이 "들어올 때" 효과
  transDur?: number;      // 초, 기본 0.25
  subtitle?: string;      // subtitles 배열이 없을 때 컷 전체 동안 보이는 자막. *강조*
  hasVoice?: boolean;     // 영상 클립에 대사가 있음 → BGM 자동으로 작아짐
  volume?: number;        // 영상 클립 원래 소리 크기 (기본: hasVoice면 1, 아니면 0)
  trimStart?: number;     // 영상 클립 앞부분 자르기(초)
  overlay?: { text: string; y?: number; size?: number; color?: string; stroke?: string; font?: FontKey };
};

export type Sub = { text: string; from: number; to: number }; // 초. *강조* 지원

export type SubStyle = {
  preset?: string;        // references/subtitle_presets 참고
  font?: FontKey;
  color?: string;
  accent?: string;        // *강조* 색
  box?: string;           // 상자 배경색 (없으면 상자 없음)
  stroke?: string;        // 테두리 색
  strokeW?: number;
  y?: number;             // 0(위)~1(아래), 자막 중심 위치
  size?: number;          // px (1080 기준)
  effect?: SubFx;
  weight?: number;
  shadow?: boolean;
};

export type AudioItem = { src: string; at: number; vol?: number; dur?: number };

export type EditProps = {
  title?: string;
  fps?: number;
  width?: number;
  height?: number;
  background?: string;
  cuts: Cut[];
  subtitles?: Sub[];
  style?: SubStyle;
  footer?: string;        // 화면 아래 작은 고지 문구 (쿠팡 파트너스 등)
  label?: { text: string; color?: string; textColor?: string }; // 왼쪽 위 라벨 (계정 경험 라벨 등)
  audio?: {
    narration?: AudioItem[];
    bgm?: { src: string; vol?: number; duckTo?: number; fadeOut?: number };
    sfx?: AudioItem[];
  };
};
