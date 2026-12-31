@echo off
title LocalizePipe Phase 5 confirmation (gapC1 D1)
cd /d C:\git\LocalizePipe-2026-10-29
node eval\scripts\run_steering_gap_phase5.js
set RC=%ERRORLEVEL%
echo.
echo Phase 5 confirmation finished exit %RC%
exit /b %RC%
