@echo off
REM Visible console for judging a staged steering arm. AGENTS 1: never headless.
REM Args: --run=<arm run> --instrument=v3 --workers=N --max-calls=N
setlocal
cd /d C:\git\LocalizePipe-2026-10-29
title LocalizePipe judge %*
echo ================================================================
echo  LocalizePipe - judging a steering arm
echo  args: %*
echo  started: %DATE% %TIME%
echo ================================================================
echo.
REM Refuse to spend a paid call while the reviewer is answering nothing. This is the placement that matters: a
REM preflight at wave start cannot see a fault that begins two hours into the wave (2026-12-10 cost 47 calls that way).
if /i not "%SKIP_JUDGE_HEALTH%"=="1" (
  node eval\scripts\check_judge_health.js --hours=3
  if errorlevel 2 (
    echo judge health check failed to run - refusing to spend calls on an unverifiable judge
    ping -n 21 127.0.0.1 >nul
    exit /b 2
  )
  if errorlevel 1 (
    echo judge is producing no verdicts - not launching a pass. Fix the reviewer route/quota first.
    ping -n 21 127.0.0.1 >nul
    exit /b 1
  )
)
node eval\scripts\judge_pool.js %*
set RC=%ERRORLEVEL%
echo.
echo ================================================================
echo  judge finished, exit code %RC%
echo ================================================================
choice /c 0q /t 20 /d q /n /m "press 0 to keep this window open, q to close it now [0/q] "
if errorlevel 2 exit /b %RC%
pause
exit /b %RC%
