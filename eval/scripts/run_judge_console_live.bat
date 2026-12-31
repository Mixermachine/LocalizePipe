@echo off
REM Judge worker pool against the real allowance. One controller process, N judges, one allowance lock.
REM
REM   +  add a judge      -  retire one (finishes its call)      0  retire all      q  quit
REM
REM Every call is a fresh `pi -p`; nothing is shared between cells. A worker that holds a call is never
REM interrupted: `-` and `0` mark it to leave, and it leaves when its call returns.
REM
REM The exit code is written to eval/runs/<run>/judge_pool_exit.json and echoed here:
REM   0 complete   2 failed or blocked cells   3 stopped with work left   4 provider pressure
REM
REM Launch: start "LocalizePipe judge pool" cmd.exe /c "eval\scripts\run_judge_console_live.bat --no-pause --workers=2"
setlocal
title LocalizePipe judge pool (regen-2026-12-04)
cd /d "%~dp0..\.."
node "eval\scripts\judge_pool.js" ^
  --run=regen-2026-12-04 ^
  --instrument=v3 ^
  --console ^
  --judge=openai/gpt-6.2-sol ^
  --thinking=medium ^
  --max-attempts=3 ^
  --max-dispatches=8 ^
  --max-tokens=420000 ^
  %*
set RC=%ERRORLEVEL%
echo.
echo judge pool exited with %RC% ^(0 complete, 2 failed/blocked, 3 stopped with work left, 4 provider pressure^)
echo   detail: eval\runs\regen-2026-12-04\judge_pool_exit.json
echo %* | findstr /C:"--no-pause" >nul 2>&1
if errorlevel 1 pause
exit /b %RC%
