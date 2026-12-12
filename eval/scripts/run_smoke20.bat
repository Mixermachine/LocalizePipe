@echo off
setlocal
title LocalizePipe v3 smoke - 20 cells
cd /d "%~dp0..\.."
cls
echo Smoke: 5 languages x 4 families, max 26 calls (20 + 6 retries)
echo ja th hi ko uk - scripts the pilot never touched
echo.
node eval\scripts\judge_cached_cells.js --instrument=v3 --run=regen-2026-12-01 ^
  --cells=ja,th,hi,ko,uk ^
  --family=index-translate-35b,index-translate-9b,translategemma-12b,translategemma-27b ^
  --trans=eval\runs\regen-2026-12-01\translations ^
  --out=eval\runs\regen-2026-12-01\verdicts_v3 ^
  --max-calls=26 --max-judges=3 --max-attempts=3
set CODE=%ERRORLEVEL%
echo.
echo smoke exited %CODE%
ping -n 26 127.0.0.1 >nul
exit /b %CODE%
