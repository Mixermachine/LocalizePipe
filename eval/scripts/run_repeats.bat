@echo off
setlocal
title LocalizePipe v3 repeats - 6 calls
cd /d "%~dp0..\.."
cls
echo Repeats only: 6 calls, forcing already-valid cells.
node eval\scripts\run_pilot.js --live --yes --repeats-only --out=eval/reports/regen-2026-12-01_pilot_repeats.json
set CODE=%ERRORLEVEL%
echo.
echo repeats exited %CODE%
ping -n 21 127.0.0.1 >nul
exit /b %CODE%
