@echo off
REM 176 judge calls, authorised 2026-12-10: two fresh pairs for tt-Latn/12b, each with its own baseline generation.
REM Generation is already complete (ms8d, ms8e). This judges 2 cells x 44 rows per round = 88 calls per round.
cd /d "%~dp0..\.."
title LocalizePipe ms8d+ms8e judging - 176 calls

call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8d-A0 --instrument=v3 --workers=2 --max-calls=44
if errorlevel 1 goto failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8d-C1 --instrument=v3 --workers=2 --max-calls=44
if errorlevel 1 goto failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8e-A0 --instrument=v3 --workers=2 --max-calls=44
if errorlevel 1 goto failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8e-C1 --instrument=v3 --workers=2 --max-calls=44
if errorlevel 1 goto failed

echo.
echo ms8d and ms8e judged: 176 calls budgeted, 176 rows.
ping -n 30 127.0.0.1 >nul
exit /b 0

:failed
echo.
echo judging FAILED - read the health guard output above. No further calls were made.
ping -n 60 127.0.0.1 >nul
exit /b 1
