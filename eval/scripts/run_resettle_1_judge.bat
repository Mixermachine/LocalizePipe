@echo off
setlocal
title LocalizePipe live re-settle round 1 - same strict-E bytes, max 100 calls
cd /d C:\git\LocalizePipe-2026-10-29
echo Live re-settle round 1: 100 same-byte draws (99 SINGLE + 1 CONFLICT), canonical instrument, max 100 calls.
if not exist "eval\runs\resettle-1-V1\meta" mkdir "eval\runs\resettle-1-V1\meta"
xcopy /E /I /Y "eval\runs\steering-resettle-1\meta" "eval\runs\resettle-1-V1\meta" >nul
node eval\scripts\judge_pool.js --run=resettle-1-V1 --trans=eval/runs/steering-resettle-1/S1 --out=eval/runs/resettle-1-V1/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=2 --max-calls=100
set RC=%ERRORLEVEL%
echo.
echo Live re-settle round 1 finished exit %RC%
exit /b %RC%
