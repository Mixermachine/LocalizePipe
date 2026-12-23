@echo off
setlocal
title LocalizePipe sc same-byte confirmation - max 2 calls
cd /d C:\git\LocalizePipe-2026-10-29
if not exist "eval\runs\resettle-sc-V1\meta" mkdir "eval\runs\resettle-sc-V1\meta"
xcopy /E /I /Y "eval\runs\steering-resettle-sc\meta" "eval\runs\resettle-sc-V1\meta" >nul
node eval\scripts\judge_pool.js --run=resettle-sc-V1 --trans=eval/runs/steering-resettle-sc/S1 --out=eval/runs/resettle-sc-V1/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=1 --max-calls=2
set RC=%ERRORLEVEL%
echo.
echo sc same-byte confirmation finished exit %RC%
exit /b %RC%
