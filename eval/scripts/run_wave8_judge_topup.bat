@echo off
cd /d "%~dp0..\.."
title Multiscript wave 8 - last judgements
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-T1a --instrument=v3 --workers=1 --max-calls=4
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-T1c --instrument=v3 --workers=1 --max-calls=5
echo.
echo wave 8 top-up done.
timeout /t 20 >nul
exit /b 0
