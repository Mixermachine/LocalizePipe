@echo off
REM Sequential judge top-ups for staged steering arms. The judge lock is global, so parallel passes refuse
REM each other; running them in one window keeps the order honest and the reason visible.
setlocal
cd /d C:\git\LocalizePipe-2026-10-29
title LocalizePipe judge chain
for %%A in (steering-phase2a-A0 steering-phase2a-A1) do (
  echo.
  echo === judging %%A ===
  node eval\scripts\judge_pool.js --run=%%A --instrument=v3 --workers=1 --max-calls=12
  echo === %%A exit %ERRORLEVEL% ===
)
echo.
echo chain finished
node eval\scripts\steering_status.js phase2a
choice /c 0q /t 20 /d q /n /m "press 0 to keep this window open, q to close it now [0/q] "
if errorlevel 2 exit /b 0
pause
