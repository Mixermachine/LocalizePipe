@echo off
cd /d "%~dp0..\.."
title Multiscript wave 9 - judging
node eval\scripts\stage_steering_arm_runs.js --round=ms9 --arms=A0
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-A0 --instrument=v3 --workers=2 --max-calls=3
node eval\scripts\stage_steering_arm_runs.js --round=ms9 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-T1a --instrument=v3 --workers=2 --max-calls=13
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-T1b --instrument=v3 --workers=2 --max-calls=13
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-T1c --instrument=v3 --workers=2 --max-calls=13
echo.
echo wave 9 judging done.
timeout /t 30 >nul
exit /b 0
