@echo off
chcp 65001 >nul
title MyBK Desktop

where node >nul 2>&1
if %errorlevel% neq 0 (
  echo [LOI] May ban chua cai Node.js! Tai tai: https://nodejs.org/
  pause
  exit /b 1
)

if not exist node_modules (
  echo Lan dau chay - dang cai dat thu vien...
  call npm install
)

call npm start
