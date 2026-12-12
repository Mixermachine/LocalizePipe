@echo off
cd /d "%~dp0..\.."
title Multiscript fix round - final judgements
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-T1a --instrument=v3 --workers=1 --max-calls=3
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-T1b --instrument=v3 --workers=1 --max-calls=3
echo.
echo msfix final judging done.
timeout /t 20 >nul
exit /b 0
