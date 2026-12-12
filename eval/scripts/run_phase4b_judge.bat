@echo off
REM phase4b: per-model Icelandic + cnr-Latn arm coverage. 5 calls (4 cells + 1 replicate top-up).
cd /d "%~dp0..\.."
title Phase4b judge (A0, A0r2, A_PM)

call eval\scripts\run_judge_steering_visible.bat --run=steering-phase4b-A0 --instrument=v3 --workers=2 --max-calls=4
if errorlevel 1 goto :failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase4b-A0r2 --instrument=v3 --workers=2 --max-calls=4
if errorlevel 1 goto :failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase4b-A_PM --instrument=v3 --workers=2 --max-calls=4
if errorlevel 1 goto :failed

echo.
echo phase4b judging complete.
exit /b 0

:failed
echo.
echo phase4b judge pass FAILED. Window stays open 30 seconds.
timeout /t 30 >nul
exit /b 1
