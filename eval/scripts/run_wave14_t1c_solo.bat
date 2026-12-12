@echo off
cd /d "%~dp0..\.."
title Multiscript wave 14 - T1c serial judgements (concurrency looked like the cause)
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-T1c --instrument=v3 --workers=1 --max-calls=16
echo.
echo serial pass done.
timeout /t 15 >nul
exit /b 0
