@echo off
chcp 65001 >nul
title 숏폼 스튜디오 업데이트
cd /d "%~dp0"
git pull
cd engine
call npm ci --no-audit --no-fund
echo.
echo 업데이트 끝. 실행.bat 으로 다시 여세요.
pause
