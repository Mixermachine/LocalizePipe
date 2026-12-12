@echo off
cd /d "%~dp0..\.."
title Multiscript wave 14 - T1c judgements (invalid cells are recorded unmeasured)
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-T1c --instrument=v3 --workers=2 --max-calls=19
echo.
echo T1c done.
timeout /t 20 >nul
exit /b 0
