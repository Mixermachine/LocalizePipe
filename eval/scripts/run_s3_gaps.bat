@echo off
setlocal
title LocalizePipe S3 generation gaps - 6 baseline cells + ms-Arab retry
cd /d "%~dp0..\.."
cls
echo S3 generation gaps (local, free):
echo   arm Gbase : ss pi grt-Beng (12b) and ik rhg-Latn ber-Tfng (9b), baseline at the reference profile
echo   arm P6dir : ms-Arab retry at num_predict 1024 (resume from the partial round)
echo.
echo [1/3] 12B baseline cells
node eval\scripts\measure_steering_arms.js --round=s3gap --arms-file=eval/steering/arms_s3gap.json --arms=Gbase --families=translategemma-12b --targets=ss,pi,grt-Beng --limit-rows=44
echo [1/3] exit %ERRORLEVEL%
echo.
echo [2/3] 9B baseline cells
node eval\scripts\measure_steering_arms.js --round=s3gap --arms-file=eval/steering/arms_s3gap.json --arms=Gbase --families=index-translate-9b --targets=ik,rhg-Latn,ber-Tfng --limit-rows=44
echo [2/3] exit %ERRORLEVEL%
echo.
echo [3/3] ms-Arab retry (num_predict 1024)
node eval\scripts\measure_steering_arms.js --round=phase6b --arms-file=eval/steering/arms_phase6.json --arms=P6dir --families=translategemma-12b --targets=ms-Arab --limit-rows=44 --num-predict=1024
echo [3/3] exit %ERRORLEVEL%
echo.
echo staging generated cells for the judge
node eval\scripts\stage_steering_arm_runs.js --round=s3gap --arms=Gbase
node eval\scripts\stage_steering_arm_runs.js --round=phase6b --arms=P6dir
echo.
echo S3 generation finished
exit /b 0
