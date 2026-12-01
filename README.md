# 숏폼 스튜디오

말하는 영상(토킹헤드)을 넣으면 **받아쓰기 → 내용 분석·레퍼런스 추천 → 점프컷·단어 자막·모션그래픽·효과음 편집**까지 도와주는 내 PC용 편집기예요.
편집기 안의 Claude 에게 말로 시켜서 고칠 수도 있어요.

- 화면: 🏠 홈(영상 넣고 분석) · 1 기획 · 2 렌더링 · 3 AI 자체편집 · 4 직접편집(실시간 미리보기·자막 디자인·컷 편집) · 5 마무리 · 보관함(스타일·모션·🧩 스킬)
- 각자 **자기 PC**에서, **자기 Claude 구독**으로 로그인해서 써요. 이 저장소에는 코드만 있고, 영상·개인 설정은 각자 PC에만 있어요.

## 필요한 것
- Windows 10/11 또는 Mac (macOS 13 이상 권장, Apple 칩·Intel 둘 다)
- [Claude 데스크톱 앱](https://claude.ai/download) + Claude 구독(Pro/Max) — 각자 자기 계정
- 나머지(Node.js · Python · ffmpeg · Git)는 설치 파일이 없으면 알아서 깔아요 (Windows: winget, Mac: Homebrew)

## 처음 설치
1. 이 저장소를 받기
   - GitHub Desktop: *Clone repository* → URL 에 `sju08312-spec/shortform-studio`
   - 또는 PowerShell: `git clone https://github.com/sju08312-spec/shortform-studio.git`
2. 받은 폴더에서 **`설치.bat`** 더블클릭 → 안내대로 (처음엔 10~20분)
   - 데이터 폴더를 물어보면 그냥 Enter (기본: `문서\숏폼스튜디오`)
3. 끝에 "로그인이 필요해요"가 나오면 **`로그인.bat`** 더블클릭 → `/login` → 자기 Claude 구독으로 로그인
4. **`실행.bat`** 더블클릭 → 브라우저에 `http://localhost:5178` 이 열려요

설치가 하는 일: 프로그램 확인 → 파이썬 패키지 → 렌더 엔진(npm) → 데이터 폴더 + `~/.shortform-studio.json`(이 PC의 경로 설정) → 효과음·배경음악 코드로 합성 → `~/.claude/skills/shortform-studio` 를 이 저장소의 `skill` 폴더에 연결 → 로그인 확인.

## Mac 에서 설치
Windows 의 `.bat` 대신 같은 이름의 **`.command`** 파일을 써요.
1. 터미널에서 받기: `git clone https://github.com/sju08312-spec/shortform-studio.git ~/Desktop/shortform-studio`
   (ZIP 으로 받았다면 터미널에서 `xattr -dr com.apple.quarantine <받은 폴더>` 를 한 번 실행하거나, 각 파일을 처음엔 **오른쪽 클릭 → 열기** 로 여세요)
2. **`설치.command`** 더블클릭 → 안내대로. Homebrew 가 없으면 설치할지 묻고, 맥 비밀번호를 물어볼 수 있어요.
   - 파이썬 패키지는 `~/.shortform-studio/venv` (앱 전용 가상환경)에 설치돼요.
3. "로그인이 필요해요"가 나오면 **`로그인.command`** → `/login`
4. **`실행.command`** 더블클릭 → 브라우저에 `http://localhost:5178`
5. 업데이트는 **`업데이트.command`**

## 업데이트
**`업데이트.bat`** 더블클릭 (= `git pull` + 엔진 패키지 맞추기). 그다음 실행.bat.

## 같이 고치기 (편집기 코드 수정)
누구나 편집기 화면·기능을 고칠 수 있어요. 편집기 안 Claude 에게 "홈 화면에 ○○ 버튼 넣어줘"처럼 시켜도 이 저장소 파일이 바뀌어요.
1. 고치기 전에 새 브랜치 만들기 (GitHub Desktop: *Current branch → New branch*, 이름 예: `내이름/자막-프리셋-추가`)
2. 고치고 실행.bat 으로 확인
3. *Commit* → *Push* → GitHub 에서 **Pull request** 만들기
4. 저장소 주인이 확인하고 합쳐요(merge). 다른 사람은 업데이트.bat 으로 받아요

규칙
- **올리면 안 되는 것**: 영상·소리 파일, 프로젝트 폴더, API 키·비밀번호, `~/.shortform-studio.json` (`.gitignore` 가 대부분 막아 줘요)
- 엔진(`engine/src`)을 고쳤으면 `engine` 폴더에서 `npm run preview:build` 로 `skill/scripts/talk/editor/preview.js` 를 다시 만들어 같이 올려요 (안 하면 미리보기와 실제 렌더가 달라져요)
- 유료 작업(HeyGen 아바타 생성 등)은 앱이 실행 전에 꼭 묻게 되어 있어요. 그 규칙은 지우지 마세요

## 폴더
```
skill/      Claude 스킬 + 편집기 앱 (scripts/talk/editor = 화면·서버, scripts/talk = 편집 스크립트)
engine/     렌더 엔진 (Remotion: talk·studio 컴포지션, 미리보기 플레이어 소스)
defaults/   처음 설치할 때 데이터 폴더에 복사되는 예시 (브랜드/예시.json)
설치.bat · 실행.bat · 업데이트.bat · 로그인.bat (Windows)
설치.command · 실행.command · 업데이트.command · 로그인.command · install.sh · find_claude.sh (Mac)
```

## 막히면
- 편집기 오른쪽 채팅에 상황을 그대로 말하기 (앱 안 Claude 가 이 저장소 코드를 보고 고쳐요)
- 렌더 "Timed out" → 한 번 더 실행
- 실행.bat 창이 바로 닫힘 → 설치.bat 을 다시 실행 (Mac: 실행.command / 설치.command)
- Mac 에서 "확인되지 않은 개발자" 경고 → 파일을 오른쪽 클릭 → 열기 → 열기 (처음 한 번)
