@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0..\.."
title Baseline round - drain judgements while 12b generates
set /a i=0
:loop
set /a i+=1
if %i% gtr 14 goto done
node eval\scripts\stage_steering_arm_runs.js --round=msbase2 --arms=A0 >nul 2>&1
call eval\scripts\run_judge_steering_visible.bat --run=steering-msbase2-A0 --instrument=v3 --workers=2 --max-calls=45
echo drained pass %i% complete
timeout /t 240 >nul
goto loop
:done
echo drain finished after %i% passes
timeout /t 20 >nul
exit /b 0
