@echo off
cd /d "%~dp0..\.."
title Multiscript wave 8 - finish tt-Latn and T1c tt on 12b
call eval\scripts\run_measure_steering_visible.bat --round=ms8 --arms-file=eval/steering/arms_ms8_cand.json --families=translategemma-12b --targets=tt-Latn --generate-timeout-ms=240000
call eval\scripts\run_measure_steering_visible.bat --round=ms8 --arms-file=eval/steering/arms_ms8_cand.json --families=translategemma-12b --targets=tt --generate-timeout-ms=240000
node eval\scripts\stage_steering_arm_runs.js --round=ms8 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-T1a --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-T1b --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-T1c --instrument=v3 --workers=2 --max-calls=14
echo.
echo wave 8 12b finish done.
timeout /t 30 >nul
exit /b 0
