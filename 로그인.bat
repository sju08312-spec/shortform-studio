@echo off
chcp 65001 >nul
title 숏폼 스튜디오 - 앱 Claude 로그인 (처음 한 번만)
echo.
echo  숏폼 스튜디오 앱 안의 Claude 로그인 창이에요. (처음 한 번만 하면 돼요)
echo.
echo   1. 글자 색 고르기 화면이 나오면 그냥 Enter
echo   2. 로그인 방법에서 "Claude account with subscription" 고르고 Enter
echo   3. 브라우저가 열리면 로그인 - 승인. 코드가 나오면 이 창에 붙여넣기(마우스 오른쪽 클릭) - Enter
echo   4. "Login successful" 이 보이면 끝. /exit 입력 후 Enter 로 닫기
echo.
pause
set "CLAUDE_EXE="
for /f "delims=" %%F in ('dir /b /s "%LOCALAPPDATA%\Claude-Data\claude.exe" 2^>nul') do set "CLAUDE_EXE=%%F"
if not defined CLAUDE_EXE (
  echo Claude 엔진을 못 찾았어요. Claude 데스크톱 앱이 설치되어 있는지 확인해 주세요.
  pause
  exit /b 1
)
"%CLAUDE_EXE%"
echo.
echo 창을 닫아도 돼요.
pause
