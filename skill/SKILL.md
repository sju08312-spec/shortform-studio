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
앱: `node scripts/talk/editor/server.mjs` → http://localhost:5178 (🏠 홈 · 1 기획 · 2 렌더링 · 3 AI 자체편집 · 4 직접편집 · 5 마무리 · 보관함. 아바타는 위 단계에 없고, 홈의 "🧑 아바타로 만들기 (선택)"을 눌렀을 때만 열림).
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
