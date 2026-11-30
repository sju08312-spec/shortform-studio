// 토킹헤드 자동 편집 — talk.json 형식 (build_talk.py 가 plan.json 으로부터 만들어 줌)
// 시간은 모두 "완성 영상" 기준 초. 단, Seg.from/to 만 원본(소스) 영상 기준 초.
import type { FontKey } from "../studio/types";

export type SegTrans = "cut" | "zoom" | "flash" | "whip";
export type Seg = {
  from: number; to: number;   // 원본에서 가져올 구간(초)
  at: number;                 // 완성 영상에서 시작 시각(초)
  zoom?: number;              // 1 = 원본, 1.15 = 펀치인
  ox?: number; oy?: number;   // 확대 기준점(0~1). 얼굴 위치
  trans?: SegTrans;           // 이 구간이 시작될 때 효과
};

export type Word = { t: string; s: number; e: number; em?: boolean };
export type Page = { s: number; e: number; words: Word[] };

export type Beat =
  | { type: "hook"; s: number; e: number; text: string; sub?: string }
  | { type: "keyword"; s: number; e: number; text: string; color?: string; y?: number; size?: number }
  | { type: "card"; s: number; e: number; text: string; sub?: string; emoji?: string; bg?: string; ink?: string }
  | { type: "list"; s: number; e: number; title: string; items: { text: string; at: number }[] }
  | { type: "chapter"; s: number; e: number; text: string }
  | { type: "emoji"; s: number; e: number; text: string; x?: number; y?: number; size?: number }
  | { type: "number"; s: number; e: number; value: number; prefix?: string; suffix?: string; label?: string }
  | { type: "versus"; s: number; e: number; left: string; right: string; leftSub?: string; rightSub?: string }
  | { type: "cta"; s: number; e: number; text: string; sub?: string }
  | { type: "split"; s: number; e: number; title: string; text?: string; emoji?: string; bg?: string; items?: { text: string; at: number }[] };

export type Theme = {
  accent: string;       // 강조색 (현재 단어, 키워드)
  accent2: string;      // 보조색 (카드 배경 등)
  ink: string;          // 진한 글자색
  paper: string;        // 밝은 바탕색
  capFont: FontKey;     // 자막 글꼴
  punchFont: FontKey;   // 키워드·카드 큰 글꼴
  capSize: number;      // 자막 크기(px)
  capY: number;         // 자막 세로 위치 0~1
  capStyle?: "box" | "color" | "karaoke" | "plain" | "boxline" | "single"; // 자막 하이라이트 방식
  capColor?: string;    // 자막 기본 글자색 (기본 흰색)
  capStroke?: string;   // 자막 테두리색 (기본 검정)
  capWeight?: number;   // 자막 굵기 (기본 900)
  gfxY?: number;       // 리스트·VS·숫자·CTA·훅이 시작되는 세로 위치 0~1 (얼굴 아래)
  lift?: number;        // 큰 그래픽이 나올 때 화면을 위로 올리는 정도(px). 0이면 안 함. 280 정도 권장
  liftScale?: number;   // 그때 함께 키우는 배율 (기본 1.25 — 아래쪽 빈틈 안 생기게)
  splitH?: number;      // split 때 위 패널 높이 0~1 (기본 0.4)
};

export type AudioItem = { src: string; at: number; vol?: number };

export type TalkProps = {
  title?: string;
  fps?: number;
  src: string;                    // 프로젝트 폴더 기준 원본(프록시) 경로
  total: number;                  // 완성 길이(초)
  segs: Seg[];
  pages: Page[];
  beats: Beat[];
  theme: Theme;
  topTitle?: { text: string; from?: number }; // 화면 위에 계속 떠 있는 제목
  progress?: boolean;             // 맨 아래 진행 막대
  grade?: string;                 // CSS filter (예: "contrast(1.06) saturate(1.08)")
  footer?: string;
  audio?: { bgm?: { src: string; vol?: number; duckTo?: number }; sfx?: AudioItem[]; voiceVol?: number };
};
