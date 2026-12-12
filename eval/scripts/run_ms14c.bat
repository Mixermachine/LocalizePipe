@echo off
cd /d "%~dp0..\.."
title Confirmation ms14c - uz-Cyrl / 12b
call eval\scripts\run_measure_steering_visible.bat --round=ms14c --arms-file=eval/steering/arms_ms14c.json --families=translategemma-12b --targets=uz-Cyrl --generate-timeout-ms=240000
node eval\scripts\stage_steering_arm_runs.js --round=ms14c --arms=A0,C1
node eval\scripts\stage_steering_arm_runs.js --round=ms14c --arms=A0 --replicate-of=A0 --replicate-cells=1 --restage
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14c-A0 --instrument=v3 --workers=2 --max-calls=2
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14c-C1 --instrument=v3 --workers=2 --max-calls=2
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14c-A0r2 --instrument=v3 --workers=1 --max-calls=2
echo.
echo ms14c done.
timeout /t 20 >nul
exit /b 0
