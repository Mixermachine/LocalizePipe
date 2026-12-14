@echo off
setlocal
title LocalizePipe S3 resume - 12b rows that hit the 180 s generation ceiling
cd /d "%~dp0..\.."
cls
echo S3 resume: the 180 s generation ceiling was too short for max-length 12B rows (num_predict 512 at ~3 tok/s).
echo Re-running with a 15 minute per-request ceiling; completed rows are kept, only missing rows are generated.
echo.
node eval\scripts\measure_steering_arms.js --round=s3gap --arms-file=eval/steering/arms_s3gap.json --arms=Gbase --families=translategemma-12b --targets=ss,pi,grt-Beng --limit-rows=44 --generate-timeout-ms=900000
echo [12b] exit %ERRORLEVEL%
echo.
node eval\scripts\measure_steering_arms.js --round=phase6b --arms-file=eval/steering/arms_phase6.json --arms=P6dir --families=translategemma-12b --targets=ms-Arab --limit-rows=44 --num-predict=1024 --generate-timeout-ms=900000
echo [ms-Arab] exit %ERRORLEVEL%
echo.
node eval\scripts\stage_steering_arm_runs.js --round=s3gap --arms=Gbase
node eval\scripts\stage_steering_arm_runs.js --round=phase6b --arms=P6dir
echo.
echo S3 resume finished
exit /b 0
