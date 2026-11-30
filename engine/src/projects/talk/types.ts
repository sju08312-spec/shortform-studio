// 토킹헤드 자동 편집 — talk.json 형식 (build_talk.py 가 plan.json 으로부터 만들어 줌)
// 시간은 모두 "완성 영상" 기준 초. 단, Seg.from/to 만 원본(소스) 영상 기준 초.
import type { FontKey } from "../studio/types";

export type SegTrans = "cut" | "zoom" | "flash" | "whip" | "soft" | "glide";
export type Seg = {
  from: number; to: number;   // 원본에서 가져올 구간(초)
  at: number;                 // 완성 영상에서 시작 시각(초)
  zoom?: number;              // 1 = 원본, 1.15 = 펀치인
  ox?: number; oy?: number;   // 확대 기준점(0~1). 얼굴 위치
  trans?: SegTrans;           // 이 구간이 시작될 때 효과
  cont?: boolean;             // 앞 조각과 소리가 이어짐 (확대만 바뀐 조각) → 이음새에서 소리를 줄이지 않음
  contNext?: boolean;         // 다음 조각이 소리가 이어짐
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
  | { type: "split"; s: number; e: number; title: string; text?: string; emoji?: string; bg?: string; items?: { text: string; at: number }[] }
  // 큰 제목 (세련된 타이포 모션): fx = blur(흐림에서 떠오름) · marker(*강조* 밑에 마커) · sweep(*강조* 그라데이션 스윕) · outline(외곽선→채우기) · mask(줄마다 아래에서 올라옴) · zoom(첫 단어 크게→제자리)
  | { type: "title"; s: number; e: number; text: string; sub?: string; fx?: "blur" | "marker" | "sweep" | "outline" | "mask" | "zoom"; size?: number; y?: number; dim?: boolean }
  // 말풍선 — 말한 사람 옆에 떠오르는 대사·속마음. x·y 는 말풍선 가운데(0~1), side 는 꼬리 방향
  | { type: "bubble"; s: number; e: number; text: string; who?: string; x?: number; y?: number; side?: "left" | "right"; kind?: "say" | "think"; color?: string; ink?: string; size?: number }
  // 자료 넣기: 캡처 화면·다른 영상·이미지·다른 스킬 효과 (file = 프로젝트 폴더 기준 경로, 예: "자료/chatgpt.png", "fx/depth-text.mp4")
  //  mode "full" = 화면 전체를 잠깐 바꿈 / "top" = 위쪽 자료 칸(얼굴은 아래) / "pip" = 자료는 화면 가득 + 내 얼굴은 오른쪽 동그라미
  | { type: "media"; s: number; e: number; file: string; mode?: "full" | "top" | "pip"; fit?: "cover" | "contain"; h?: number; bg?: string;
      zoom?: [number, number];        // 천천히 확대 (시작→끝 배율). 이미지 기본 [1, 1.06]
      focus?: [number, number];       // 확대 중심 (0~1, 0~1)
      scroll?: boolean;               // 긴 캡처를 위→아래로 스크롤
      frame?: "phone" | "browser";    // 휴대폰·브라우저 틀 안에 넣기
      vol?: number;                   // 영상 자료의 소리 (기본 0 = 무음, 내 목소리는 계속)
      credit?: string;                // 출처 표시 (작게)
      marks?: Mark[] };               // 형광펜·동그라미·밑줄·네모·화살표 (그려지듯 등장)
export type Mark = { kind: "circle" | "box" | "underline" | "highlight" | "arrow"; x: number; y: number; w?: number; h?: number; at?: number; color?: string };

export type Theme = {
  accent: string;       // 강조색 (현재 단어, 키워드)
  accent2: string;      // 보조색 (카드 배경 등)
  ink: string;          // 진한 글자색
  paper: string;        // 밝은 바탕색
  capFont: FontKey;     // 자막 글꼴
  punchFont: FontKey;   // 키워드·카드 큰 글꼴
  capSize: number;      // 자막 크기(px)
  capY: number;         // 자막 세로 위치 0~1
  capStyle?: "box" | "color" | "karaoke" | "plain" | "boxline" | "single" | "emblock"; // emblock = 강조 단어만 색 블록 // 자막 하이라이트 방식
  capColor?: string;    // 자막 기본 글자색 (기본 흰색)
  capStroke?: string;   // 자막 테두리색 (기본 검정)
  capWeight?: number;   // 자막 굵기 (기본 900)
  gfxY?: number;       // 리스트·VS·숫자·CTA·훅이 시작되는 세로 위치 0~1 (얼굴 아래)
  lift?: number;        // 큰 그래픽이 나올 때 화면을 위로 올리는 정도(px). 0이면 안 함. 280 정도 권장
  liftScale?: number;   // 그때 함께 키우는 배율 (기본 1.25 — 아래쪽 빈틈 안 생기게)
  splitH?: number;      // split 때 위 패널 높이 0~1 (기본 0.4)
  capLook?: "classic" | "clean";   // clean = 테두리 없이 부드러운 그림자 + 단어가 흐림에서 떠오름 (세련된 자막)
  motion?: "playful" | "clean";    // clean = 훅·키워드가 통통 튀지 않고 흐림·마스크로 등장
  titleFx?: "blur" | "marker" | "sweep" | "outline" | "mask" | "zoom";   // clean 일 때 훅 제목 효과
  pipScale?: number;    // 자료 + 얼굴 동그라미(pip) 때 얼굴 영상 축소 배율 (기본 0.5)
  pipY?: number;        // 동그라미 세로 위치 0~1 (기본 0.6)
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
  audio?: { bgm?: { src: string; vol?: number; duckTo?: number }; sfx?: AudioItem[]; voiceVol?: number; voice?: string };
};
