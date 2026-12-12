@echo off
cd /d "%~dp0..\.."
title Multiscript wave 9 - last two judgements
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-T1c --instrument=v3 --workers=1 --max-calls=3
echo.
echo wave 9 top-up done.
timeout /t 20 >nul
exit /b 0
