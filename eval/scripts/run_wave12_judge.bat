@echo off
cd /d "%~dp0..\.."
title Multiscript wave 12 - judging
node eval\scripts\stage_steering_arm_runs.js --round=ms12 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms12-T1a --instrument=v3 --workers=2 --max-calls=15
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms12-T1b --instrument=v3 --workers=2 --max-calls=15
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms12-T1c --instrument=v3 --workers=2 --max-calls=15
echo.
echo wave 12 judging done.
timeout /t 20 >nul
exit /b 0
