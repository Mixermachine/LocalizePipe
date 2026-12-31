@echo off
REM Confirmation of the tt-Latn / translategemma-12b winner: fresh generations for BOTH arms in this round, so the
REM comparison never reuses the bytes that produced the selection.
cd /d "%~dp0..\.."
title Multiscript confirmation - tt-Latn on 12b

node eval\scripts\measure_steering_arms.js --round=ms8c --arms-file=eval/steering/arms_ms8c.json --families=translategemma-12b --targets=tt-Latn --generate-timeout-ms=240000

node eval\scripts\stage_steering_arm_runs.js --round=ms8c --arms=A0,C1
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8c-A0 --instrument=v3 --workers=2 --max-calls=2
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8c-C1 --instrument=v3 --workers=2 --max-calls=2

echo.
echo confirmation round done.
timeout /t 30 >nul
exit /b 0
