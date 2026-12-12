@echo off
REM Judge worker pool, simulated: the control surface with no provider calls and no spend.
REM
REM   +  add a judge      -  retire one (finishes its call)      0  retire all      q  quit
REM
REM Nothing here contacts a model. Verdicts go to eval/runs/<run>/sim_verdicts, so a simulation can
REM never be mistaken for data. Use this to rehearse the keys at real speed.
REM
REM Launch: start "LocalizePipe judge pool (sim)" cmd.exe /c "eval\scripts\run_judge_console_sim.bat --no-pause"
setlocal
title LocalizePipe judge pool SIMULATED (regen-2026-12-01)
cd /d "%~dp0..\.."
node "eval\scripts\judge_pool.js" ^
  --run=regen-2026-12-01 ^
  --simulate ^
  --console ^
  --task-ms-min=1500 ^
  --task-ms-max=4000 ^
  --max-attempts=3 ^
  --max-dispatches=8 ^
  %*
set RC=%ERRORLEVEL%
echo.
echo simulated pool exited with %RC% ^(0 complete, 2 failed/blocked, 3 stopped with work left, 4 provider pressure^)
echo %* | findstr /C:"--no-pause" >nul 2>&1
if errorlevel 1 pause
exit /b %RC%
