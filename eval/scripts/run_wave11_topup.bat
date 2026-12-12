@echo off
cd /d "%~dp0..\.."
title Multiscript wave 11 - last judgements
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms11-T1a --instrument=v3 --workers=1 --max-calls=3
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms11-T1c --instrument=v3 --workers=1 --max-calls=7
echo.
echo wave 11 top-up done.
timeout /t 20 >nul
exit /b 0
