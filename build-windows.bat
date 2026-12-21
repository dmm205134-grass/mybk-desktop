@echo off
chcp 65001 >nul
title Dong goi MyBK Desktop cho Windows

echo ==================================================
echo   MyBK Desktop - Tao file cai dat Windows (.exe)
echo ==================================================
echo.

where node >nul 2>&1
if %errorlevel% neq 0 (
  echo [LOI] May ban chua cai Node.js!
  echo Hay tai Node.js LTS tai: https://nodejs.org/
  echo Cai xong thi chay lai file build-windows.bat nay nhe.
  pause
  exit /b 1
)

echo [1/2] Dang cai dat thu vien (Electron ^& Electron Builder)...
call npm install
if %errorlevel% neq 0 (
  echo [LOI] Cai dat thu vien that bai. Hay kiem tra ket noi mang.
  pause
  exit /b 1
)

echo.
echo [2/2] Dang dong goi file cai dat .exe cho Windows...
call npm run dist:win
if %errorlevel% neq 0 (
  echo [LOI] Dong goi that bai.
  pause
  exit /b 1
)

echo.
echo ==================================================
echo   HOAN TAT!
echo   Mo thu muc "dist" de lay file cai dat:
echo   - MyBK Desktop Setup 1.0.0.exe (Co icon ngoai man hinh Desktop)
echo   - MyBK-Desktop-Portable-1.0.0.exe (Chay ngay khong can cai)
echo ==================================================
explorer dist
pause
