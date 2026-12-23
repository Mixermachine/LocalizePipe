@echo off
setlocal
title LocalizePipe live re-settle round 1 resume - remaining singles, remaining table budget 16
cd /d C:\git\LocalizePipe-2026-10-29
echo Resume resettle-1-V1: only missing cells run; hard remaining table cap 16 calls.
node eval\scripts\judge_pool.js --run=resettle-1-V1 --trans=eval/runs/steering-resettle-1/S1 --out=eval/runs/resettle-1-V1/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=2 --max-calls=16
set RC=%ERRORLEVEL%
echo.
echo Resettle-1 resume finished exit %RC%
exit /b %RC%
