@echo off
REM phase4a judging: baselines, replicate pairs, then the two Icelandic arms. 12 calls, one pool at a time.
cd /d "%~dp0..\.."
title Phase4a judge (A0, A0r2, A_FULL, A_BTN)

node eval\scripts\stage_steering_arm_runs.js --round=phase4a --arms=A0,A_FULL,A_BTN
if errorlevel 1 goto :failed
node eval\scripts\stage_steering_arm_runs.js --round=phase4a --arms=A0 --replicate-of=A0 --replicate-cells=3
if errorlevel 1 goto :failed

call eval\scripts\run_judge_steering_visible.bat --run=steering-phase4a-A0 --instrument=v3 --workers=2 --max-calls=4
if errorlevel 1 goto :failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase4a-A0r2 --instrument=v3 --workers=2 --max-calls=4
if errorlevel 1 goto :failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase4a-A_FULL --instrument=v3 --workers=2 --max-calls=2
if errorlevel 1 goto :failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase4a-A_BTN --instrument=v3 --workers=2 --max-calls=2
if errorlevel 1 goto :failed

echo.
echo phase4a judging complete.
exit /b 0

:failed
echo.
echo phase4a judge pass FAILED. Window stays open 30 seconds.
timeout /t 30 >nul
exit /b 1
