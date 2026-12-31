@echo off
REM Plan C wave C1: judge the 37 BASE cells that already exist as translations but were never judged.
REM 37 cells x 44 rows = 1,628 calls, authorised 2026-12-10 as part of Plan C (3,256 total for both sides).
REM The preflight A0 check is skipped on purpose: it counts the MEASURE tree, and these cells come from
REM eval/runs/regen-2026-12-01, so coverage is verified by row count (37 x 44, checked before launch).
cd /d "%~dp0..\.."
title LocalizePipe Plan C C1 - base judging 1628 calls

call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-A0 --instrument=v3 --workers=2 --max-calls=1628
if errorlevel 1 goto failed

echo.
echo C1 base judging finished.
ping -n 30 127.0.0.1 >nul
exit /b 0

:failed
echo.
echo C1 FAILED or stopped by the health guard - read the output above. Do not relaunch with a bigger budget.
ping -n 60 127.0.0.1 >nul
exit /b 1
