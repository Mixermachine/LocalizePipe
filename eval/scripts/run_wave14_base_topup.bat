@echo off
cd /d "%~dp0..\.."
title Multiscript wave 14 - six baselines were unseeded, judge them now
node eval\scripts\stage_steering_arm_runs.js --round=ms14 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms14 --arms=A0 --replicate-of=A0 --replicate-cells=20 --restage
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-A0 --instrument=v3 --workers=2 --max-calls=8
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-A0r2 --instrument=v3 --workers=2 --max-calls=20
echo.
echo baseline top-up done.
timeout /t 20 >nul
exit /b 0
