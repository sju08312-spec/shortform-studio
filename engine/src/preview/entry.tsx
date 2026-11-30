// 숏폼 스튜디오 앱(localhost:5178)의 "실시간 미리보기" — 렌더 없이 브라우저에서 바로 재생
// 빌드: npm run preview:build  →  shortform-studio/scripts/talk/editor/preview.js
// 앱에서 쓰는 법: StudioPreview.mount(div, talkJson, "/api/p/<프로젝트>/file") · .update(talkJson) · .seek(초) · .time()
import React, { useImperativeHandle, useRef, useState, forwardRef } from "react";
import { createRoot, Root } from "react-dom/client";
import { Player, PlayerRef } from "@remotion/player";
import { Talk } from "../projects/talk/Talk";
import type { TalkProps } from "../projects/talk/types";

type Handle = { set: (p: TalkProps) => void; player: () => PlayerRef | null };

const App = forwardRef<Handle, { initial: TalkProps }>(({ initial }, ref) => {
  const [props, setProps] = useState<TalkProps>(initial);
  const pr = useRef<PlayerRef>(null);
  useImperativeHandle(ref, () => ({ set: setProps, player: () => pr.current }), []);
  const fps = props.fps ?? 30;
  return (
    <Player
      ref={pr}
      component={Talk as any}
      inputProps={props as any}
      durationInFrames={Math.max(1, Math.round(props.total * fps))}
      fps={fps}
      compositionWidth={1080}
      compositionHeight={1920}
      controls
      clickToPlay
      doubleClickToFullscreen
      spaceKeyToPlayOrPause
      showVolumeControls
      acknowledgeRemotionLicense
      numberOfSharedAudioTags={24} // 숫자 카운트처럼 효과음이 한꺼번에 여러 개 나는 곳이 있어서 (기본 5개면 멈춤)
      style={{ width: "100%", aspectRatio: "9 / 16", borderRadius: 12, overflow: "hidden", background: "#000" }}
    />
  );
});

let root: Root | null = null;
let el: HTMLElement | null = null;
const handle = React.createRef<Handle>();

const api = {
  mount(target: HTMLElement, props: TalkProps, base: string) {
    (window as any).remotion_staticBase = base.replace(/\/$/, "");
    if (root && el === target) { handle.current?.set(props); return; }
    root?.unmount();
    el = target;
    root = createRoot(target);
    root.render(<App ref={handle} initial={props} />);
  },
  // 같은 프로젝트에서 내용만 바뀜 → 재생 위치 유지
  update(props: TalkProps) {
    const p = handle.current?.player();
    const frame = p?.getCurrentFrame() ?? 0;
    handle.current?.set(props);
    setTimeout(() => { const q = handle.current?.player(); if (q && frame) q.seekTo(Math.min(frame, Math.round(props.total * (props.fps ?? 30)) - 1)); }, 0);
  },
  seek(sec: number, play = true) {
    const p = handle.current?.player();
    if (!p) return;
    p.seekTo(Math.max(0, Math.round(sec * 30)));
    if (play) p.play();
  },
  time() { const p = handle.current?.player(); return p ? p.getCurrentFrame() / 30 : 0; },
  pause() { handle.current?.player()?.pause(); },
  unmount() { root?.unmount(); root = null; el = null; },
};
(window as any).StudioPreview = api;
