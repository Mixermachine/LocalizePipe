@echo off
REM Two fresh pairs for tt-Latn/12b, each with its OWN baseline generation.
REM Why: ms8c-A0 and ms8c2-A0 were byte-identical, so the earlier "two pairs" shared one baseline and its sd was
REM candidate-side only. Generation here is local and free. Judging is a separate, authorised spend of 176 calls.
cd /d "%~dp0..\.."
title LocalizePipe ms8d+ms8e generation - two independent pairs for tt-Latn

node eval\scripts\measure_steering_arms.js --round=ms8d --arms-file=eval/steering/arms_ms8d.json --families=translategemma-12b --targets=tt-Latn --generate-timeout-ms=240000
if errorlevel 1 goto failed
node eval\scripts\stage_steering_arm_runs.js --round=ms8d --arms=A0,C1
if errorlevel 1 goto failed

node eval\scripts\measure_steering_arms.js --round=ms8e --arms-file=eval/steering/arms_ms8e.json --families=translategemma-12b --targets=tt-Latn --generate-timeout-ms=240000
if errorlevel 1 goto failed
node eval\scripts\stage_steering_arm_runs.js --round=ms8e --arms=A0,C1
if errorlevel 1 goto failed

echo.
echo generation done: ms8d and ms8e staged. NOT judged - 176 calls are authorised separately.
ping -n 30 127.0.0.1 >nul
exit /b 0

:failed
echo.
echo generation FAILED - see eval\reports\steering_ms8d.log / steering_ms8e.log
ping -n 60 127.0.0.1 >nul
exit /b 1
