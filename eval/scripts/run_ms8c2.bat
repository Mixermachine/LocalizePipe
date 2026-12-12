@echo off
REM Fresh-generation confirmation with two samples per arm: the bare tt-Latn tag flips script between samples, so the
REM floor must come from two fresh baseline samples, not from re-judging one.
cd /d "%~dp0..\.."
title Confirmation ms8c2 - tt-Latn, two samples per arm

node eval\scripts\measure_steering_arms.js --round=ms8c2 --arms-file=eval/steering/arms_ms8c2.json --families=translategemma-12b --targets=tt-Latn --generate-timeout-ms=240000

node eval\scripts\stage_steering_arm_runs.js --round=ms8c2 --arms=A0,A0b,C1,C1b
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8c2-A0 --instrument=v3 --workers=2 --max-calls=2
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8c2-A0b --instrument=v3 --workers=2 --max-calls=2
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8c2-C1 --instrument=v3 --workers=2 --max-calls=2
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8c2-C1b --instrument=v3 --workers=2 --max-calls=2

echo.
echo ms8c2 done.
timeout /t 30 >nul
exit /b 0
