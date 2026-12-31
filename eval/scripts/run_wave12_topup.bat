@echo off
cd /d "%~dp0..\.."
title Multiscript wave 12 - last judgements
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms12-T1a --instrument=v3 --workers=1 --max-calls=2
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms12-T1b --instrument=v3 --workers=1 --max-calls=2
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms12-T1c --instrument=v3 --workers=1 --max-calls=2
echo.
echo wave 12 top-up done.
timeout /t 15 >nul
exit /b 0
