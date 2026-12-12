@echo off
cd /d "%~dp0..\.."
title Multiscript wave 10 - 12b candidates then judge
REM 9b is complete; 12b runs alone (rule 18).
call eval\scripts\run_measure_steering_visible.bat --round=ms10 --arms-file=eval/steering/arms_ms10_cand.json --families=translategemma-12b --targets=ff,ff-Adlm,ff-Arab,mg,mg-Arab,kk,kk-Arab --generate-timeout-ms=240000
node eval\scripts\stage_steering_arm_runs.js --round=ms10 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms10-T1a --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms10-T1b --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms10-T1c --instrument=v3 --workers=2 --max-calls=14
echo.
echo wave 10 12b done.
timeout /t 30 >nul
exit /b 0
