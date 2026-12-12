@echo off
cd /d "%~dp0..\.."
title Multiscript wave 14 - finish judging
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-T1a --instrument=v3 --workers=2 --max-calls=7
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-T1b --instrument=v3 --workers=2 --max-calls=3
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-T1c --instrument=v3 --workers=2 --max-calls=19
echo.
echo wave 14 judging done.
timeout /t 20 >nul
exit /b 0
