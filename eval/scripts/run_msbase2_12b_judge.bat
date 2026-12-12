@echo off
cd /d "%~dp0..\.."
title Baseline round - judge 12b cells as they land
node eval\scripts\stage_steering_arm_runs.js --round=msbase2 --arms=A0
call eval\scripts\run_judge_steering_visible.bat --run=steering-msbase2-A0 --instrument=v3 --workers=2 --max-calls=25
echo.
echo msbase2 12b interim judging done.
timeout /t 20 >nul
exit /b 0
