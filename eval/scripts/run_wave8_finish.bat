@echo off
cd /d "%~dp0..\.."
title Multiscript wave 8 - finish 9b remainder and all 12b, then judge
call eval\scripts\run_measure_steering_visible.bat --round=ms8 --arms-file=eval/steering/arms_ms8_cand.json --families=index-translate-9b --targets=tt,tt-Latn --generate-timeout-ms=180000
call eval\scripts\run_measure_steering_visible.bat --round=ms8 --arms-file=eval/steering/arms_ms8_cand.json --families=translategemma-12b --targets=az,az-Arab,az-Cyrl,tg,tg-Arab,tt,tt-Latn --generate-timeout-ms=180000
node eval\scripts\stage_steering_arm_runs.js --round=ms8 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-T1a --instrument=v3 --workers=2 --max-calls=16
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-T1b --instrument=v3 --workers=2 --max-calls=16
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-T1c --instrument=v3 --workers=2 --max-calls=16
echo.
echo wave 8 finish done.
timeout /t 30 >nul
exit /b 0
