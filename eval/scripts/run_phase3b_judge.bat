@echo off
REM Stage and judge Round 1 of the is/cnr shipping plan. One console so the three arms are judged in order and
REM only one judge pool holds judge.lock at a time.
cd /d "%~dp0..\.."
title Phase3b judge (A_FULL, A_BTN, A_ICU)

echo staging round 1 arms...
node eval\scripts\stage_steering_arm_runs.js --round=phase3b --arms=A_FULL,A_BTN,A_ICU
if errorlevel 1 goto :failed

call eval\scripts\run_judge_steering_visible.bat --run=steering-phase3b-A_FULL --instrument=v3 --workers=2 --max-calls=4
if errorlevel 1 goto :failed

call eval\scripts\run_judge_steering_visible.bat --run=steering-phase3b-A_BTN --instrument=v3 --workers=2 --max-calls=2
if errorlevel 1 goto :failed

call eval\scripts\run_judge_steering_visible.bat --run=steering-phase3b-A_ICU --instrument=v3 --workers=2 --max-calls=2
if errorlevel 1 goto :failed

echo.
echo phase3b judging complete.
exit /b 0

:failed
echo.
echo phase3b judge pass FAILED. Window stays open 30 seconds.
timeout /t 30 >nul
exit /b 1
