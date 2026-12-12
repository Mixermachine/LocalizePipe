@echo off
cd /d "%~dp0..\.."
title Multiscript wave 10 - last judgements
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms10-T1b --instrument=v3 --workers=1 --max-calls=3
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms10-T1c --instrument=v3 --workers=1 --max-calls=4
echo.
echo wave 10 top-up done.
timeout /t 20 >nul
exit /b 0
