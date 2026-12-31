@echo off
title Plan C2 resume - yo (A0) and ms-Arab (S1) short cells
cd /d "%~dp0...."
echo === resuming the two cells the update truncated: A0/yo, S1/ms-Arab ===
node eval/scripts/measure_steering_arms.js --round=planC2 --arms-file=eval/steering/arms_planC2.json --families=translategemma-12b --generate-timeout-ms=90000 --targets=yo,ms-Arab
set RC=%ERRORLEVEL%
if not "%RC%"=="0" (echo === generation failed: %RC% === & exit /b %RC%)
echo === staging ===
node eval/scripts/stage_steering_arm_runs.js --round=planC2 --arms=A0,S1
set RC=%ERRORLEVEL%
if not "%RC%"=="0" (echo === staging failed: %RC% === & exit /b %RC%)
node eval/scripts/check_round_complete.js --round=planC2 --arms=A0,S1 --expect=84 --union --rounds=planC,planC2,planC2b
set RC=%ERRORLEVEL%
echo === gate: %RC% ===
exit /b %RC%
