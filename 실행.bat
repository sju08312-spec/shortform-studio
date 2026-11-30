@echo off
chcp 65001 >nul
title 숏폼 스튜디오
echo 숏폼 스튜디오를 여는 중이에요... (이 창을 닫으면 앱도 꺼져요)
start "" /min cmd /c "timeout /t 2 >nul & start http://localhost:5178"
node "%~dp0skill\scripts\talk\editor\server.mjs"
pause
