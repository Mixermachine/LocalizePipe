@echo off
cd /d "%~dp0..\.."
title Baseline round - judge 9b cells
node eval\scripts\stage_steering_arm_runs.js --round=msbase2 --arms=A0
call eval\scripts\run_judge_steering_visible.bat --run=steering-msbase2-A0 --instrument=v3 --workers=2 --max-calls=44
REM the last two cells may land while the first pass judges; stage again and pick them up
node eval\scripts\stage_steering_arm_runs.js --round=msbase2 --arms=A0
call eval\scripts\run_judge_steering_visible.bat --run=steering-msbase2-A0 --instrument=v3 --workers=2 --max-calls=8
echo.
echo msbase2 9b judging done.
timeout /t 20 >nul
exit /b 0
