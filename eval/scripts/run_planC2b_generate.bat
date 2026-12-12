@echo off
title Plan C2b - tt-Latn and uz-Cyrl, A0 + S1
echo === Plan C2b: the two directives no round covered ===
node eval/scripts/measure_steering_arms.js --round=planC2b --arms-file=eval/steering/arms_planC2b.json --families=translategemma-12b --generate-timeout-ms=120000 --targets=tt-Latn,uz-Cyrl
set RC=%ERRORLEVEL%
if not "%RC%"=="0" (echo === generation failed: %RC% === & exit /b %RC%)
node eval/scripts/stage_steering_arm_runs.js --round=planC2b --arms=A0,S1
set RC=%ERRORLEVEL%
if not "%RC%"=="0" (echo === staging failed: %RC% === & exit /b %RC%)
node eval/scripts/check_round_complete.js --round=planC2b --arms=A0,S1 --expect=2 --union --rounds=planC,planC2,planC2b
set RC=%ERRORLEVEL%
echo === gate: %RC% ===
exit /b %RC%
