@echo off
cd /d "%~dp0..\.."
title Multiscript fix round - judging
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-A0 --instrument=v3 --workers=2 --max-calls=2
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-T1a --instrument=v3 --workers=2 --max-calls=8
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-T1b --instrument=v3 --workers=2 --max-calls=8
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-T1c --instrument=v3 --workers=2 --max-calls=8
echo.
echo msfix judging done.
timeout /t 30 >nul
exit /b 0
