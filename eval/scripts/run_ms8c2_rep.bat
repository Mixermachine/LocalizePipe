@echo off
cd /d "%~dp0..\.."
title Confirmation ms8c2 - re-judge A0 bytes for the judge-noise floor
node eval\scripts\stage_steering_arm_runs.js --round=ms8c2 --arms=A0 --replicate-of=A0 --replicate-cells=1 --restage
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8c2-A0r2 --instrument=v3 --workers=1 --max-calls=2
echo.
echo ms8c2 floor replicate done.
timeout /t 20 >nul
exit /b 0
