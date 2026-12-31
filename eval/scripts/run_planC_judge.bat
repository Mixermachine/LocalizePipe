@echo off
REM Plan C judging, staged: base side then steered side, in batches of 8 cells so every batch is a checkpoint.
REM 37 cells x 44 rows per side = 1,628 calls per side, 3,256 for both (authorised 2026-12-10).
REM A batch that ends with 0 verdicts stops the plan: that is the ms8e invalid-answer mode, not a budget problem.
cd /d "%~dp0..\.."
title LocalizePipe Plan C - judging 3256 calls in batches

setlocal
set ROUND=planC
set MAX=352

echo === base side (A0) ===
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-A0 --instrument=v3 --workers=2 --max-calls=%MAX%
if errorlevel 1 goto failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-A0 --instrument=v3 --workers=2 --max-calls=%MAX%
if errorlevel 1 goto failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-A0 --instrument=v3 --workers=2 --max-calls=%MAX%
if errorlevel 1 goto failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-A0 --instrument=v3 --workers=2 --max-calls=%MAX%
if errorlevel 1 goto failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-A0 --instrument=v3 --workers=2 --max-calls=%MAX%
if errorlevel 1 goto failed

echo === steered side (S1) ===
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-S1 --instrument=v3 --workers=2 --max-calls=%MAX%
if errorlevel 1 goto failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-S1 --instrument=v3 --workers=2 --max-calls=%MAX%
if errorlevel 1 goto failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-S1 --instrument=v3 --workers=2 --max-calls=%MAX%
if errorlevel 1 goto failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-S1 --instrument=v3 --workers=2 --max-calls=%MAX%
if errorlevel 1 goto failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-S1 --instrument=v3 --workers=2 --max-calls=%MAX%
if errorlevel 1 goto failed

echo.
echo Plan C judging finished: 10 batches of up to %MAX% calls.
echo Next: node eval\scripts\score_planC.js --write
ping -n 30 127.0.0.1 >nul
exit /b 0

:failed
echo.
echo A batch stopped (health guard or 0 verdicts). Read the output above; do not relaunch with a bigger budget.
ping -n 60 127.0.0.1 >nul
exit /b 1
