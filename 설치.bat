@echo off
chcp 65001 >nul
title 숏폼 스튜디오 설치
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
echo.
pause
