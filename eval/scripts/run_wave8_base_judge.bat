@echo off
cd /d "%~dp0..\.."
title Multiscript wave 8 - baseline judgements
node eval\scripts\stage_steering_arm_runs.js --round=ms8 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms8 --arms=A0 --replicate-of=A0 --replicate-cells=16 --restage
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-A0 --instrument=v3 --workers=2 --max-calls=10
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-A0r2 --instrument=v3 --workers=2 --max-calls=16
echo.
echo wave 8 baseline judgements done.
timeout /t 20 >nul
exit /b 0
