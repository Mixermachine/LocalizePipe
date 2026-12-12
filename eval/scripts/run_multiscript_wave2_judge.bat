@echo off
REM Top up wave 2 judging. All 30 cells are translated; the first judge pass stopped at 5-6 of 10 cells per arm.
cd /d "%~dp0..\.."
title Multiscript wave 2 judge top-up

call eval\scripts\run_judge_steering_visible.bat --run=steering-ms2-T1a --instrument=v3 --workers=2 --max-calls=10
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms2-T1b --instrument=v3 --workers=2 --max-calls=10
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms2-T1c --instrument=v3 --workers=2 --max-calls=10

echo.
echo wave 2 judges topped up.
ping -n 31 127.0.0.1 >nul
exit /b 0
