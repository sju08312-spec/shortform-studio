// 한글 글꼴 — 쓰는 글꼴만 그때그때 불러와요 (렌더 속도 때문에)
//  · 구글 폰트: @remotion/google-fonts
//  · 내려받은 글꼴(Pretendard·SUIT·Wanted Sans, OFL): 프로젝트 fonts/ 폴더 (build_talk.py 가 숏폼스튜디오/글꼴 에서 복사)
import { continueRender, delayRender, staticFile } from "remotion";
import type { FontKey } from "./types";

type Loaded = { fontFamily: string };
const opts = (weights: string[]) => ({ weights, subsets: ["korean", "latin"], ignoreTooManyRequestsWarning: true }) as any;

// 내려받은 글꼴: FontFace 로 직접 등록하고, 다 불러올 때까지 렌더를 기다리게 함
const local = (family: string, file: string): Loaded => {
  if (typeof document !== "undefined") {
    const h = delayRender(`글꼴 ${family}`);
    Promise.all([["600", "SemiBold"], ["700", "Bold"], ["800", "ExtraBold"]].map(([w, n]) =>
      new FontFace(family, `url("${staticFile(`fonts/${file}-${n}.woff2`)}")`, { weight: w }).load().then((ff) => { (document.fonts as any).add(ff); })))
      .catch((e) => console.warn(`글꼴 ${family} 을(를) 못 불러왔어요 (프로젝트 fonts/ 확인):`, e))
      .finally(() => continueRender(h));
  }
  return { fontFamily: `"${family}", "Noto Sans KR", sans-serif` };
};

const LOADERS: Record<FontKey, () => Loaded> = {
  NotoSansKR: () => require("@remotion/google-fonts/NotoSansKR").loadFont("normal", opts(["700", "900"])),
  BlackHanSans: () => require("@remotion/google-fonts/BlackHanSans").loadFont("normal", opts(["400"])),
  Jua: () => require("@remotion/google-fonts/Jua").loadFont("normal", opts(["400"])),
  DoHyeon: () => require("@remotion/google-fonts/DoHyeon").loadFont("normal", opts(["400"])),
  NanumMyeongjo: () => require("@remotion/google-fonts/NanumMyeongjo").loadFont("normal", opts(["800"])),
  Gaegu: () => require("@remotion/google-fonts/Gaegu").loadFont("normal", opts(["700"])),
  NanumPenScript: () => require("@remotion/google-fonts/NanumPenScript").loadFont("normal", opts(["400"])),
  GowunDodum: () => require("@remotion/google-fonts/GowunDodum").loadFont("normal", opts(["400"])),
  Sunflower: () => require("@remotion/google-fonts/Sunflower").loadFont("normal", opts(["700"])),
  SongMyung: () => require("@remotion/google-fonts/SongMyung").loadFont("normal", opts(["400"])),
  IBMPlexSansKR: () => require("@remotion/google-fonts/IBMPlexSansKR").loadFont("normal", opts(["500", "700"])),
  GothicA1: () => require("@remotion/google-fonts/GothicA1").loadFont("normal", opts(["600", "800"])),
  Hahmlet: () => require("@remotion/google-fonts/Hahmlet").loadFont("normal", opts(["600", "800"])),
  GowunBatang: () => require("@remotion/google-fonts/GowunBatang").loadFont("normal", opts(["700"])),
  NotoSerifKR: () => require("@remotion/google-fonts/NotoSerifKR").loadFont("normal", opts(["700", "900"])),
  GasoekOne: () => require("@remotion/google-fonts/GasoekOne").loadFont("normal", opts(["400"])),
  BagelFatOne: () => require("@remotion/google-fonts/BagelFatOne").loadFont("normal", opts(["400"])),
  Orbit: () => require("@remotion/google-fonts/Orbit").loadFont("normal", opts(["400"])),
  Pretendard: () => local("Pretendard", "Pretendard"),
  SUIT: () => local("SUIT", "SUIT"),
  WantedSans: () => local("Wanted Sans", "WantedSans"),
};

const cache: Partial<Record<FontKey, string>> = {};
export const useFont = (key: FontKey): string => {
  if (!cache[key]) cache[key] = (LOADERS[key] ?? LOADERS.NotoSansKR)().fontFamily;
  return cache[key] as string;
};
