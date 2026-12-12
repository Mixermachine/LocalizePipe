@echo off
cd /d "%~dp0..\.."
title Multiscript fix round - top up uz 12b then judge
call eval\scripts\run_measure_steering_visible.bat --round=msfix --arms-file=eval/steering/arms_msfix_cand.json --families=translategemma-12b --targets=uz --generate-timeout-ms=150000
node eval\scripts\stage_steering_arm_runs.js --round=msfix --arms=T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-T1a --instrument=v3 --workers=2 --max-calls=8
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-T1b --instrument=v3 --workers=2 --max-calls=8
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-T1c --instrument=v3 --workers=2 --max-calls=8
echo.
echo msfix topup + judging done.
timeout /t 30 >nul
exit /b 0
