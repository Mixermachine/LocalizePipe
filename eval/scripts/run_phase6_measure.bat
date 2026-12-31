@echo off
setlocal
title LocalizePipe phase 6 - re-measure 6 unprovable cells
cd /d "%~dp0..\.."
cls
echo Phase 6: re-measuring 6 cells at the reference profile so temperature 0 is PROVEN, not asserted.
echo   arm P6base : iu-Cans lu sc tw za   on index-translate-9b (no directive ships for these)
echo   arm P6dir  : ms-Arab              on translategemma-12b (its current shipped directive)
echo.
echo [1/2] 9B baseline cells
node eval\scripts\measure_steering_arms.js --round=phase6 --arms-file=eval/steering/arms_phase6.json --arms=P6base --families=index-translate-9b --targets=iu-Cans,lu,sc,tw,za --limit-rows=44
echo [1/2] exit %ERRORLEVEL%
echo.
echo [2/2] 12B steered cell
node eval\scripts\measure_steering_arms.js --round=phase6 --arms-file=eval/steering/arms_phase6.json --arms=P6dir --families=translategemma-12b --targets=ms-Arab --limit-rows=44
echo [2/2] exit %ERRORLEVEL%
echo.
echo phase 6 generation finished - stage and judge next
exit /b 0
