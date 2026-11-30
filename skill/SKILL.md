---
name: shortform-studio
description: 나만의 숏폼 자동화 스튜디오. 토킹헤드(내가 말하는 촬영본·HeyGen 아바타) 자동 편집 — 점프컷·단어 하이라이트 자막·모션그래픽·효과음 — 과 6단계 앱(아바타→기획→렌더링→AI편집→직접편집→마무리)도 포함. 채팅으로 "기획 → 이미지 → 소리 → 영상화 → 확인 → 편집" 6단계를 진행해 9:16 릴스/쇼츠 mp4를 만든다. 쿠팡 상품 링크나 제품 사진으로 리뷰형·제품광고형·숏드라마형 영상 만들기, 인물 사진으로 캐릭터 시트(얼굴 고정) 만들기, 내가 찍은 영상의 말 없는 구간 자르기·세로 변환·자막 넣기, 자막 디자인 바꾸기, 쿠팡 파트너스 문구 넣기에 쓴다. 사용자가 "숏폼 스튜디오", "영상 만들기 시작", "이 상품으로 릴스", "숏드라마 만들어줘", "이 영상 편집해줘", "자막 넣어줘", "캐릭터 시트 만들어줘", "무음 컷", "다음 단계"라고 하면 이 스킬을 쓴다.
---

# 숏폼 스튜디오

edit.json 하나에 컷·자막·소리를 적고, Remotion으로 렌더해 영상을 만드는 스킬이다. Claude가 "홍아린 스튜디오"의 두뇌 역할을 한다. 단계마다 결과를 보여 주고, 사용자가 "다음 단계"라고 하면 넘어간다.

## 폴더

```
<데이터 폴더>/   ← PC마다 다름: ~/.shortform-studio.json 의 \"studio\" (기본: 문서/숏폼스튜디오)
  프로젝트/2026-11-25_<이름>/   ← 영상 하나 = 폴더 하나
     기획안.md   edit.json   prompts.json
     img/ (c01.png … poster.png)   clips/ (영상 클립)   audio/ (narr*.mp3, bgm.mp3, sfx/)   refs/ (참조 사진)   out/
  캐릭터보관함/<이름>/  sheet.png, 원본.jpg, 설명.md   ← 얼굴 고정용, 영상마다 재사용
  브랜드/<계정>.json                  ← 계정별 말투·자막·라벨·목소리 (예: 브랜드/예시.json)
  소리/  bgm_*.mp3, sfx_*.mp3          ← 공용 BGM·효과음 (프로젝트 audio/ 로 복사해서 씀)
```
렌더 엔진: ~/.shortform-studio.json 의 \"engine\" 폴더 (저장소의 `engine/`) — `studio`·`talk` 컴포지션 (`src/projects/`).

스크립트는 모두 이 스킬의 `scripts/` 에 있다. 실행은 `cd ~/.claude/skills/shortform-studio/scripts` 후 `python <스크립트> <프로젝트이름 일부>`.

| 스크립트 | 하는 일 |
|---|---|
| `new_project.py <이름> --type 리뷰\|제품광고\|숏드라마 --brand <계정>` | 프로젝트 폴더 + edit.json 템플릿 + 기획안.md 틀 |
| `image_gen.py <p> --batch [--only c03]` | prompts.json 으로 컷 이미지 생성 (OpenAI/Gemini API 키 필요) |
| `fit.py <이미지…> [--focus 0.35]` | 이미지를 1080x1920으로 맞춤 (웹에서 받은 이미지에) |
| `tts.py <p> "문장 *강조*" --at 초 --subs [--voice SunHi\|InJoon\|Hyunsu] [--rate +8%]` | 무료 나레이션 + 단어 타이밍 자막 |
| `subs.py <p> --voice-cuts \| --cut c04 \| --file x.mp3 --at 3` | whisper 받아쓰기 자막 (`--model small` 기본, 빠르게는 base) |
| `import_video.py <p> <영상> [--clean]` | 내 영상: 말 없는 구간 자르기 + 잡음·음량 정리 → 컷으로 |
| `check.py <p>` | 렌더 전 컷 모아보기 → out/컷확인.jpg |
| `render.py <p> [--draft] [--sheet] [--check]` | 최종 렌더 → out/<제목>_vN.mp4 (draft는 절반 크기) |

## 시작할 때

1. 무엇을 만들지 한 번에 묻는다 (AskUserQuestion, 이미 말했으면 생략): **유형**(리뷰형/제품광고형/숏드라마형/내 영상 편집), **계정**(브랜드 폴더에 있는 것 / 없음), **재료**(상품 링크·제품 사진·인물 사진·영상 파일).
2. `숏폼스튜디오/브랜드/<계정>.json` 을 읽고 페르소나·말투·금지 규칙을 따른다. (예: 써 본 척 금지, 효능 단정 금지).
3. `new_project.py` 로 폴더를 만든다.
4. 상단에 진행 표시를 붙여 답한다: `✓기획 · ▶이미지 · 소리 · 영상화 · 확인 · 편집`.

## 1. 기획

- 상품 링크가 있으면 ego 브라우저(ego-browser 스킬)로 상품명·가격·옵션·리뷰 상위 내용을 읽는다. 리뷰에서 **실제 구매자가 반복해서 말하는 장점 3개**를 소구점으로 뽑는다.
- `기획안.md` 를 채운다: 한 문장 컨셉, 구성(컷 수·길이·9:16), 핵심 소구점, 컷 표(타임코드 · 화면[구도] · 동작 · 대사/나레이션 · 자막 · 소리).
- 규칙
  - **첫 1~2초 훅**: 질문형·경고형·숫자형 중 하나.
  - **컷마다 구도를 다르게** (로우앵글·하이앵글·손 클로즈업·전신·옆모습·어깨 너머·투샷).
  - **한 컷에 동작 하나만** (영상 AI 연기가 과장되지 않게).
  - 숏드라마: 대사는 영상 AI가 인물 입으로 말하게 하고, 나레이션은 마지막 포스터 한 줄만.
  - 리뷰형: 문제 → 제품 등장 → 소구점 1·2·3 → 결말 포스터.
  - 마지막은 제품 포스터(이미지 그대로, 영상화 안 함).
- edit.json 의 cuts 개수·dur·subtitle 을 기획에 맞게 고친다. 보여 주고 "다음 단계 ▶ 이미지"를 기다린다.

## 2. 이미지

**캐릭터(인물) 시트 먼저.** 인물 사진이 있거나 같은 인물이 여러 컷에 나오면 시트를 만들어 `캐릭터보관함/<이름>/sheet.png` 에 저장한다 (다음 영상에서 재사용).
시트 프롬프트: "Character reference sheet of this person, same face exactly. Top row: full body front, front, 3/4, side profile, back. Bottom row: smiling, neutral, surprised, calm. Large face close-up on the right. Plain beige studio background, consistent outfit: …" (시트는 `noFit: true`).

**컷 이미지 = 매 컷마다 시트 + 원본 사진 + 제품 사진을 refs 로 같이 건다.** 그래야 얼굴·제품 모양이 컷마다 안 바뀐다. `prompts.json` 에 컷별로 적는다:
```json
[{"id":"c01","prompt":"[로우앵글] 9:16 photo, ... 한 가지 동작 ...","refs":["@캐릭터/준호/sheet.png","refs/준호_원본.jpg","refs/제품.png"]}]
```
만드는 방법 두 가지:
- **API**: 환경변수 `OPENAI_API_KEY`(GPT Image) 또는 `GEMINI_API_KEY` 가 있으면 `image_gen.py --batch`. ⚠ 이미지당 비용이 나가므로 처음 돌리기 전에 컷 수와 함께 사용자에게 확인받는다.
- **웹(무료)**: ego 브라우저로 gemini.google.com 에서 컷마다 참조 이미지 첨부 + 프롬프트 → 원본 크기로 받아 `img/<id>.png` 로 저장 → `fit.py`. 

포스터·글자가 들어간 이미지는 **만든 뒤 직접 열어 보고 한글 오타를 확인**한다. 틀리면 그 컷만 다시.
끝나면 `check.py` 로 컷확인.jpg 를 만들어 Read 로 보고, 얼굴·제품이 달라진 컷이 없는지 확인한 뒤 사용자에게 보여 준다.

## 3. 소리

- 나레이션: `tts.py <p> "문장" --at <초> --subs`. 계정 브랜드 json 의 voice/rate 를 쓴다. `*강조*` 는 자막에서만 강조색, 읽을 땐 빠진다.
- 숏드라마 대사는 녹음하지 않는다 (4단계 영상 AI가 말함 → 그 컷에 `"hasVoice": true`).
- BGM: `소리/` 에서 골라 `audio/bgm.mp3` 로 복사 → `"bgm": {"src":"audio/bgm.mp3","vol":0.3,"duckTo":0.1}`. 말(나레이션·hasVoice 컷)이 나오면 자동으로 작아진다.
- 효과음: `audio/sfx/` 로 복사 → `"sfx":[{"src":"audio/sfx/sfx_pop.mp3","at":0.05,"vol":0.5}]`. 장면 전환·제품 등장에만, 겹치지 않게.
- 새 BGM·효과음이 필요하면 Pixabay 등 무료 사이트에서 ego로 받아 `소리/` 에 추가한다 (라이선스 확인).

## 4. 영상화

- **기본(무료)**: 이미지 컷에 `motion` 을 줘서 Remotion이 움직이게 한다. 제품 소개·리뷰형은 이걸로 충분하다.
- **영상 AI(유료, 숏드라마·인물 연기)**: Kling/Veo 등에서 이미지→영상. 프롬프트는 "한 컷에 동작 하나, 카메라 움직임 하나, 대사는 한국어로 '…'". 결과를 `clips/<id>.mp4` 로 저장하고 컷의 src 를 바꾼다. 대사 있으면 `"hasVoice": true`. 비용이 들므로 사용자 확인 후 진행.

## 5. 확인

`check.py` → 컷확인.jpg 를 보여 주고 "마음에 안 드는 컷만 골라 주세요"라고 한다. 고른 컷만 2·4단계를 다시 한다. 빠른 전체 미리보기가 필요하면 `render.py --draft --sheet`.

## 6. 편집 (렌더)

- 대사 있는 클립이 있으면 `subs.py <p> --voice-cuts` → 받아쓴 자막을 읽고 틀린 글자를 edit.json 에서 고친다.
- `render.py <p> --sheet` → out/sheet.jpg 를 Read 로 확인 (자막 잘림·겹침·오타). 문제 있으면 고쳐서 다시.
- 쿠팡 파트너스 영상이면 `"footer": "쿠팡 파트너스 활동의 일환으로 수수료를 제공받습니다"` 필수. AI 생성 영상이면 계정 규칙에 따라 표시.
- 완성 파일 경로를 알려 주고, 수정 요청("자막 노란 예능으로", "3번 컷 빼줘", "효과음 줄여줘")은 edit.json 만 고쳐 다시 렌더한다.

## 토킹헤드 모드 + 6단계 앱 (내가 말하는 영상 / 아바타 영상) — 2026-11-27 추가

말하는 사람이 나오는 영상(촬영본·HeyGen 아바타)은 아래 "내 영상 편집 모드" 대신 이 모드를 쓴다. 스크립트는 `scripts/talk/`, 엔진은 Remotion `talk` 컴포지션.
앱: `node scripts/talk/editor/server.mjs` → http://localhost:5178
**2026-11-30 5단계로 개편**: ① 기획(p2, 처음 화면 · 새 프로젝트 · 인터뷰 · 추천 · 자료 · 다 맡기기) → ② 촬영·소스(p0, 영상 넣기·분석 · 📋 촬영 가이드 `촬영가이드.md` · 아바타는 버튼으로 p3/p1) → ③ 편집(p5, 🤖 AI 초안 · 미리보기·디자인 · 🖤 편집기 · 대본 자동 편집 p4) → ④ 점검(p8, 터지는 영상 체크 `/api/p/<p>/check` 9항목 + 🧑‍⚖️ 종합 점검 `점검.md`) → ⑤ 완성(p6, 렌더 · 커버 · 위키) + 📚 보관함(p7). 단계마다 맨 아래 💬 내 의견 / 다음 단계 →.
**📏 내 편집 규칙 (항상 적용, 2026-11-30)**: `위키/규칙/편집규칙.json` (+ 편집규칙.md, 스킬 `my-shortform-rules`) · `talk/rules.py [--off id|--on id]` — 끄기는 사용자가 말할 때만. build_talk.py 가 code 규칙을 지킴: 머뭇거림·반복(앞뒤가 쉼으로 떨어진 0.7초 이하 소리 덩어리만) 제거, 줌 1.10↔1.25, 브랜드 자막(형광 노랑 #EEFF41·검정, Pretendard, capStyle `emblock` = 강조어만 색 블록), 3초 넘는 화면은 소리 이어 둔 채(`cont`/`contNext`) 확대만 바꿈. 테마 순서: 기본 → 레시피 → 규칙 → 프로젝트 themeOverride(이게 이김). 앱 채팅·AI 초안·추천·다 맡기기에 규칙이 들어가고, 점검은 훅 2초·CTA 를 규칙 기준으로 봄. 보관함 맨 위 📏 카드에서 보기·끄기·내 규칙 추가.
**렌더 디스크 정리**: render_talk.py 는 필요한 파일만 하드링크한 `.render_public` 을 public 으로 쓰고, 끝나면 자기가 만든 `%TEMP%/remotion-*` 를 지움 (예전엔 렌더마다 프로젝트 전체를 복사해 C: 가 찼음).
**맨 위 ＋ 새로 만들기**: 제목만 적으면 `날짜_제목` 프로젝트(같은 날 같은 제목이면 -2) → ① 기획으로.
**컷은 소리 기준 (2026-11-30)**: 받아쓰기 단어 시각은 쉼이 단어에 묻혀 부정확 → build_talk.py 가 원본 소리 크기(10ms, `_speech.npz` 캐시)로 말/쉼을 찾아 구간 시작·끝을 실제 말 시작·끝(여유 앞 0.08 · 뒤 0.14초)에 붙이고, 0.45초 넘는 쉼만 잘라 냄. 근처에 쉼이 없으면 음절 사이 가장 조용한 순간에서 자름. 예전 방식은 plan.json `"cutBy": "words"`.
🏠 홈(앱 첫 화면) = 영상 넣기 → prep_talk.py(편집용 변환·받아쓰기·plan 뼈대) → 앱 안 Claude가 **내용 분석** → 프로젝트의 `분석.md` + **추천 레퍼런스 3개 `추천.json`** (후보 `_레퍼런스후보.json` = TOP10 릴스·레시피·7축·내 레퍼런스에서만 고름 → 홈 카드의 "적용"은 apply-pack/recipe/axis, "적용 취소"는 plan.json.bak 복원). 영상 생성·렌더·업로드는 안 함. 앱 안 Claude는 처음 한 번 `/login` 필요. 보관함의 🧩 스킬 = 데이터 폴더의 상위 폴더·`<데이터 폴더>/스킬/`의 .skill 파일 목록(내용·실행 코드 수 표시) → 설치(`talk/skill_tool.py`, ~/.claude/skills) · 제거(휴지통으로, shortform-studio·ego-browser·synced 는 보호) · "이 스킬로 해줘"(채팅 입력칸에만 적음). 프로젝트 "지우기" = `숏폼스튜디오/휴지통/<이름>__지운시각…` 으로 옮기기(되살리기 가능).
직접편집(4단계) = **실시간 미리보기**(Remotion Player, 렌더 없이 재생) + **자막 디자인 패널**(프리셋 12종·하이라이트 방식·글꼴·글자/강조/테두리/박스 글자색·위치·크기 → `plan.themeOverride`) + **컷 편집**(썸네일·끌어서 순서·시작/끝 ±0.1초·빼기·재생 중 컷 표시) + 되돌리기(Ctrl+Z). 고치면 자동 저장 → `POST /api/p/<p>/build` 가 build_talk.py 를 돌려 talk.json 을 돌려줌(0.3초 안팎).
미리보기 파일은 `editor/preview.js` — `workflowB_remotion/src/projects/talk/*` 이나 `src/preview/entry.tsx` 를 고치면 workflowB_remotion 에서 `npm run preview:build` 로 다시 만든다 (안 하면 미리보기와 실제 렌더가 달라짐).
앱 오른쪽 💬 채팅은 데스크톱 앱의 Claude Code 엔진(claude.exe -p, cwd=프로젝트)을 부른다 — 이 스킬을 따르고 plan.json 만 고친 뒤 build. 📚 보관함 탭 = `talk/library/recipes.json`(편집 스타일, plan.json `recipe`) + `motions.json`(모션 부품) + `axes.json`(7축: 기획·컷·자막·모션·디자인·효과음·음악, 선택지마다 ref·patch 또는 chat) + 예시 영상 `숏폼스튜디오/보관함/`(make_library.py, `--axes`). 🔥 /trends = `보관함/trends.json`(릴스별 analysis 7축 + pack). "TOP10 새로 조사"는 `~/ego/trend-reels-20261127/round-01~06.mjs` 방식(해시태그 수집 → 메타 → 계정 릴스탭 중간값 대비 배수 → 프레임 캡처 → 분석, 광고·협찬 제외) 후 write_trends.py 형식으로 저장.

**대본 없이 찍은 영상**
1. `python talk/prep_talk.py <영상> <이름>` → 프로젝트 폴더(src.mp4·whisper.json·받아쓰기.txt·contact.jpg·plan.json 뼈대)
2. contact.jpg 로 얼굴 위치 확인 → plan.json `face`, `themeOverride.gfxY`(얼굴 아래, 보통 0.45~0.5)
3. 받아쓰기를 읽고 plan.json 작성: 훅(결론·역발상, 중간에 있어도 맨 앞으로) → 문제(versus) → 전환(card+riser) → 핵심 3(list/item) → 반전·증거(keyword·number, flash) → 질문 → CTA. 60~75초 안쪽, 반복·군더더기 삭제.
   - clips: 완성 순서대로 `{from,to,role,text?,zoom?,trans?}` — whisper 오타는 `text` 로 고쳐 쓰기(실제 말한 시각에 자동 정렬)
   - beats: `{type, at: 원본초 또는 "말한 단어", dur 또는 until, …}`, `riser: true`
4. `build_talk.py <폴더>` → 자막확인.txt 로 끊김·오타 확인 → `render_talk.py <폴더> --still 1 8 20 …` 로 겹침·잘림 확인 → `render_talk.py <폴더>` → `finish.py <폴더>`

**대본이 있는 영상(아바타 등)**: 프로젝트 `script.md`(모션 표시 문법은 script_to_plan.py 맨 위) → 영상 → `prep_talk.py <영상> x --dir <폴더>` → `script_to_plan.py <폴더>` → build → render. 대본도 위 구조로 쓴다.
**아바타**: `캐릭터보관함/<이름>/avatar.json` {avatar_id, voice_id, engine}. `avatar_render.py <폴더> --avatar <이름>` 은 비용 안내만, `--yes` 는 사용자 확인 후에만(HeyGen 크레딧). 키: 환경변수 HEYGEN_API_KEY.
**효과음**: `숏폼스튜디오/소리/synth/*.wav` (make_sfx.py 합성, 저작권 없음). 모션 종류별 자동 배치.

**다른 스킬 효과 자동 제안 (2026-11-30)**: 기획·편집안·훅·모션 얘기가 나오면 설치된 스킬(~/.claude/skills)과 스튜디오 기본 모션에서 어울리는 효과를 1~3개 **먼저 제안**한다(이름을 몰라도 됨). 사용자가 고르기 전엔 적용하지 않는다. 앱 채팅은 시작할 때 스킬 목록·대표 효과를 받는다(server.mjs `skillCatalogText`). 사용자용 예시 페이지 = 앱 `/skill/<폴더>`.
- 적용: 그 스킬 방법대로 장면 길이의 1080x1920 클립/이미지를 `프로젝트/fx/` 에 만들고 → 아래 media 로 넣기 → build. 렌더가 길거나 패키지 설치·유료 생성이 필요하면 먼저 묻는다.

**📎 자료 넣기 · 🤖 다 맡기기 (2026-11-30)** — 앱 1단계 기획 화면
- 기획 화면 순서: 🤖 다 맡기기 바(추천까지 / 편집안 적용까지 / 미리보기까지, `plan.맡기기전.json` 백업 → "↩ 맡기기 전으로") → 🎤 인터뷰(`인터뷰.json`: value·appeal·target·mood·cta·refs) → ✨ 추천(`기획추천.md`) → 📎 자료 → ⚙️ 옵션(새 주제·대본).
- 자료 파일: `프로젝트/자료/` + `자료/목록.json`(file·kind·src·credit), 계획: `자료계획.json` 행 = {id, at, t, say, need, how, url, prompt, query, show, frame, marks, why, status(todo|ready|applied), file}.
- how 7가지: upload(내 파일) · capture(공개 웹 → `talk/capture_web.py <폴더> <주소> [--view phone|desktop] [--long]`, 크롬 개발자 도구로 찍음) · ego(로그인 화면, 사용자가 버튼을 눌렀을 때만 ego 브라우저로 찍기만) · video(남의 영상은 내려받지 않음 → 정지 화면 ego 캡처 또는 사용자 화면 녹화) · make(코드로 표·도식) · gen(GPT·Gemini 웹용 프롬프트 → 사용자가 만들어 올림) · stock(Pexels·Pixabay 검색어) · skill.
- media 비트: `{"type":"media","at":"말한 단어","dur":초,"file":"자료/x.png","mode":"top|pip|full","frame":"phone|browser","scroll":true,"zoom":[1,1.08],"focus":[x,y],"marks":[{"kind":"circle|box|underline|highlight|arrow","x","y","w","h","at"}],"credit":"출처","vol":0}`. `pip` = 자료 가득 + 얼굴 오른쪽 동그라미(theme.pipScale·pipY), `top` = 위쪽 칸(영상이 아래로 내려감), `full` = 화면 통째로.
- 자료 출처 원칙: 내 자료 → 공식·공공기관·언론·공식 통계 → 직접 만든 표. 위키·블로그·커뮤니티 금지. 인터뷰 ⑦ = 직접 가진 자료(own).

**✨ 세련된 디자인 (2026-11-30)** — 직접편집 🎨 자막 디자인의 "세련된 스타일" 6종(모던 미니멀·마커 하이라이트·브랜드 블루·에디토리얼 명조·임팩트 제목·아웃라인 채우기)
- themeOverride: `capLook:"clean"`(테두리 없는 그림자 자막, 단어별 흐림→선명) · `motion:"clean"`(훅·키워드를 TitleText 로) · `titleFx: blur|marker|sweep|outline|mask|zoom` · `punchFont` · `capFont` · `capWeight`.
- 글꼴 추가(구글, OFL): IBMPlexSansKR · GothicA1 · Hahmlet · GowunBatang · NotoSerifKR · GasoekOne · BagelFatOne · Orbit (`engine/src/projects/studio/fonts.ts`).
- 내려받은 글꼴(OFL, 공식 GitHub): Pretendard · SUIT · WantedSans (600·700·800) → `숏폼스튜디오/글꼴/` 에 원본+라이선스. 쓰면 build_talk.py 가 `프로젝트/fonts/` 로 복사, 엔진은 FontFace+delayRender 로 불러옴 (없으면 Noto Sans KR 로 대체).
- 큰 제목 비트 `{"type":"title","at","dur","text":"줄\n*강조*","sub","fx","dim"}` — 엔진 `talk/Type.tsx`(video-shotcraft 타이포 수법: 같은 진행값으로 위치·흐림·투명도, expo-out, 마커 밑줄, 그라데이션 스윕).
- 엔진을 고치면 engine 에서 `npm run preview:build` (미리보기 = 실제 렌더 맞추기).

**📖 나만의 위키 · 피드백 스킬 (2026-11-30)** — `숏폼스튜디오/위키` (git — 원하면 각자 비공개 GitHub 저장소를 remote 로 연결)
- `talk/wiki_sync.py`: 영상은 **마무리에서 사용자가 고른 것만**(`위키/영상목록.json`, `--save-project 이름 --parts all|summary,interview,plan,design,motion,materials,refs,feedback,thumb` / `--remove-project`). 자동으로 아무거나 넣지 않는다. 바뀐 게 있을 때만 커밋·푸시.
- 피드백: `--feedback "내용" --project 이름 --tag 디자인|자막|모션|기획|자료|음악|앱` → `위키/피드백/피드백.md` + 스킬 `~/.claude/skills/my-shortform-feedback` 재생성. 앱 채팅에는 최근 피드백 30줄이 매번 들어간다.
- 앱: 보관함 맨 위 📖 내 위키(평소 접힘, 검색·문서 보기·피드백 남기기) · 마무리의 "📖 이 영상, 위키에 남길까요?"(전 과정 / 고른 것만 / 빼기).
- 편집 스타일(레시피)은 앱에서 없앰 → 위키 `디자인/편집스타일.md` 에만 보관. 추천 후보에서도 뺌.

**🖤 편집점 편집기 (직접편집 맨 위)**: selfish-shortform-edit 의 검은 타임라인 편집기를 연결. `talk/to_shortform_editor.py <폴더> [--refresh]` 가 talk.json → `<프로젝트>/편집기/video/main/`(media/cut.mp4 점프컷 · edit.json 자막·위 글자·카메라 줌·효과음 · Pretendard) 를 만들고, 앱이 `server.ts --project <프로젝트>/편집기 --port 4317~` 를 켬. 편집기 안 수정은 그 edit.json 에 저장되고, 「⬅ 편집기 수정 가져오기」= `talk/from_shortform_editor.py <폴더> [--off]` 가 `편집기/보낸편집안.json`(없으면 지금 talk.json 으로 다시 계산)과 비교해 plan.json `editorImport`(완성 기준 초: captions·beats·camera·sfx)에 저장 → build_talk.py 가 우선 사용 (안 바뀐 위 글자는 스튜디오 원래 모션 유지, 글자 바뀐 건 title 비트, 편집기 전용 요소는 건너뜀). 렌더는 편집기의 「렌더」(HyperFrames, 처음엔 npx 로 받음) → `편집기/renders/`. "다시 가져오기" = 스튜디오 편집안으로 새로 (기존 edit.json 은 edit.*.bak.json).

**🧭 항목별로 고르기 (보관함)**: 선택지 = `library/axes.json` + `보관함/축추가.json`(🔎 리서치로 찾은 것, mine) − `보관함/축숨김.json`(✕). 탭마다 🔎 레퍼런스 리서치(`/api/axes/research`, 조회수 1만+·공식 출처만) · ⚡ 이 영상에 최적화(`/api/p/<p>/axis-optimize`, plan.json.bak 백업).

## 내 영상 편집 모드 (이미지 컷 위주, 예전 방식)

`new_project.py` → `import_video.py <p> <영상> --clean` → `subs.py <p> --voice-cuts` → 자막 오타 수정 → `render.py <p> --sheet`.
- 잘린 길이가 너무 많으면(원본의 절반 이상) `--noise -40` 또는 `--min-silence 0.7` 로 다시.
- 가로 영상은 가운데 기준으로 세로로 꽉 채워진다. 사람이 한쪽에 있으면 컷확인으로 확인.

## edit.json 핵심

```json
{
  "title": "곰돌이손난로_리뷰",
  "cuts": [
    {"id":"c01","src":"img/c01.png","dur":2.4,"motion":"punch","transition":"cut","subtitle":"","overlay":{"text":"곰돌이 손난로","y":0.16}},
    {"id":"c02","src":"clips/c02.mp4","dur":3.0,"hasVoice":true,"trimStart":0.2,"motion":"none","transition":"white"}
  ],
  "subtitles": [{"text":"주머니에서 *곰돌이*가 나와요","from":5.33,"to":7.28}],
  "style": {"preset":"tongtong","font":"Jua","color":"#FFFFFF","accent":"#FFE7A3","stroke":"#FF6FAE","y":0.7,"size":88,"effect":"bounce"},
  "label": {"text":"써본템","color":"#FF9FC8","textColor":"#4B3544"},
  "footer": "쿠팡 파트너스 활동의 일환으로 수수료를 제공받습니다",
  "audio": {"narration":[{"src":"audio/narr01.mp3","at":0.3}], "bgm":{"src":"audio/bgm.mp3","vol":0.3,"duckTo":0.1}, "sfx":[]}
}
```
- `subtitles` 가 비어 있으면 컷의 `subtitle` 이 컷 길이 동안 나온다.
- 전체 길이 = 컷 dur 합. 나레이션 길이(tts 출력에 표시)에 맞춰 dur 를 조정한다.

**자막 프리셋**(style.preset): drama 드라마 · influencer 인플루언서 · info 정보 · tongtong 통통한 릴스 · point 길쭉한 포인트 · handwrite 손글씨 · emotion 감성 명조 · mintbox 민트 박스 · whiteoutline 흰 글씨 테두리 · yellowvariety 노란 예능 · blackbox · whitebox · yellowbox · pinkbox
**글꼴**: NotoSansKR, BlackHanSans, Jua, DoHyeon, NanumMyeongjo, Gaegu, NanumPenScript, GowunDodum, Sunflower, SongMyung
**자막 효과**(effect): none · pop(톡) · rise(아래에서) · drop(위에서) · typing(한 글자씩) · bounce(통통) · grow(크게 시작) · blurIn(흐릿하게 시작)
**화면 움직임**(motion): none · zoomIn(천천히 다가가기) · zoomOut · push(빠르게 다가가기) · punch(컷마다 톡 당기기) · panL · panR · panUp · panDown · shake(핸드헬드)
**화면 전환**(transition, 컷이 들어올 때): cut · fade · white(흰 번쩍) · black(검게 잠깐) · zoom(확 당기기) · blur(흐려졌다 또렷) · slideL · slideUp

## 막힐 때

- 렌더 "Timed out": 한 번 더 실행. 계속되면 `render.py --check` 로 빠진 파일 확인.
- 자막이 화면 밖/너무 김: 한 줄 13자 안팎. `tts.py --max-chars 11`.
- 한글 경로 문제 없음. 프로젝트 이름은 일부만 써도 찾는다 (`render.py 곰돌이`).
- whisper small 모델은 처음 실행 때 약 460MB를 내려받는다.
