@echo off
setlocal
title LocalizePipe re-settle third draw - mni-Beng conflict, max 1 call
cd /d C:\git\LocalizePipe-2026-10-29
if not exist "eval\runs\resettle-1-T-V1\meta" mkdir "eval\runs\resettle-1-T-V1\meta"
xcopy /E /I /Y "eval\runs\steering-resettle-1-T\meta" "eval\runs\resettle-1-T-V1\meta" >nul
node eval\scripts\judge_pool.js --run=resettle-1-T-V1 --trans=eval/runs/steering-resettle-1-T/S1 --out=eval/runs/resettle-1-T-V1/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=1 --max-calls=1
set RC=%ERRORLEVEL%
echo.
echo Re-settle third draw finished exit %RC%
exit /b %RC%
