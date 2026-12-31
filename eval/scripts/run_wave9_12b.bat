@echo off
cd /d "%~dp0..\.."
title Multiscript wave 9 - 12b candidates then judge
REM One family, one target list, one invocation (state rule 18).
call eval\scripts\run_measure_steering_visible.bat --round=ms9 --arms-file=eval/steering/arms_ms9_cand.json --families=translategemma-12b --targets=ha,ha-Arab,so,so-Arab,wo,wo-Arab --generate-timeout-ms=240000
node eval\scripts\stage_steering_arm_runs.js --round=ms9 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-T1a --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-T1b --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-T1c --instrument=v3 --workers=2 --max-calls=14
echo.
echo wave 9 12b done.
timeout /t 30 >nul
exit /b 0
