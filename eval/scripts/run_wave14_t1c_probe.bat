@echo off
cd /d "%~dp0..\.."
title Multiscript wave 14 - T1c probe (empty judge responses last time)
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-T1c --instrument=v3 --workers=1 --max-calls=2
echo.
echo probe done.
timeout /t 10 >nul
exit /b 0
