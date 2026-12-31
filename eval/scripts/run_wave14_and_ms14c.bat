@echo off
cd /d C:\git\LocalizePipe-2026-10-29
cd eval\scripts
title Wave 14 top-ups + ms14c confirmation (9 calls)
call run_judge_steering_visible.bat --run=steering-ms14-T1a --instrument=v3 --workers=2 --max-calls=6
call run_judge_steering_visible.bat --run=steering-ms14-T1b --instrument=v3 --workers=1 --max-calls=2

node ..\..\eval\scripts\stage_steering_arm_runs.js --round=ms14c --arms=A0,C1
node ..\..\eval\scripts\stage_steering_arm_runs.js --round=ms14c --arms=A0 --replicate-of=A0 --replicate-cells=1 --restage
call run_judge_steering_visible.bat --run=steering-ms14c-A0 --instrument=v3 --workers=1 --max-calls=2
call run_judge_steering_visible.bat --run=steering-ms14c-C1 --instrument=v3 --workers=1 --max-calls=2
call run_judge_steering_visible.bat --run=steering-ms14c-A0r2 --instrument=v3 --workers=1 --max-calls=2
echo.
echo all done.
