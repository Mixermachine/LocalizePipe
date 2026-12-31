@echo off
cd /d "%~dp0..\.."
title Confirmation pair - tt-Latn / 12b (fresh A0 vs fresh C1)
node eval\scripts\stage_steering_arm_runs.js --round=msconf --arms=A0,C1
node eval\scripts\stage_steering_arm_runs.js --round=msconf --arms=A0 --replicate-of=A0 --replicate-cells=1 --restage
call eval\scripts\run_judge_steering_visible.bat --run=steering-msconf-A0 --instrument=v3 --workers=2 --max-calls=2
call eval\scripts\run_judge_steering_visible.bat --run=steering-msconf-C1 --instrument=v3 --workers=2 --max-calls=2
call eval\scripts\run_judge_steering_visible.bat --run=steering-msconf-A0r2 --instrument=v3 --workers=1 --max-calls=2
echo.
echo msconf done.
timeout /t 20 >nul
exit /b 0
