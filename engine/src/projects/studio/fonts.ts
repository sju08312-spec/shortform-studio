// 한글 구글 폰트 — 쓰는 글꼴만 그때그때 불러와요 (렌더 속도 때문에)
import type { FontKey } from "./types";

type Loaded = { fontFamily: string };
const opts = (weights: string[]) => ({ weights, subsets: ["korean", "latin"], ignoreTooManyRequestsWarning: true }) as any;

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
};

const cache: Partial<Record<FontKey, string>> = {};
export const useFont = (key: FontKey): string => {
  if (!cache[key]) cache[key] = (LOADERS[key] ?? LOADERS.NotoSansKR)().fontFamily;
  return cache[key] as string;
};
