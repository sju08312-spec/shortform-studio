import React from "react";
import { Composition } from "remotion";
import { Studio, calcStudioMetadata, defaultStudioProps } from "./projects/studio/Studio";
import { Talk, calcTalkMetadata, defaultTalkProps } from "./projects/talk/Talk";

// talk  : 말하는 영상(토킹헤드) 자동 편집 — talk.json → --props, 프로젝트 폴더 → --public-dir
// studio: 이미지·클립 컷으로 만드는 숏폼 — edit.json → --props
export const Root: React.FC = () => (
  <>
    <Composition id="talk" component={Talk} defaultProps={defaultTalkProps} calculateMetadata={calcTalkMetadata} durationInFrames={90} fps={30} width={1080} height={1920} />
    <Composition id="studio" component={Studio} defaultProps={defaultStudioProps} calculateMetadata={calcStudioMetadata} durationInFrames={90} fps={30} width={1080} height={1920} />
  </>
);
