@echo off
REM phase5a judging and decision. Order matters: the replicate tree must exist BEFORE it is judged, or the pool
REM exits 0 on an empty stack and the round ends with no floor.
cd /d "%~dp0..\.."
title Phase5a judge + decide

echo [1/6] staging every arm and the A0 replicate
node eval\scripts\stage_steering_arm_runs.js --round=phase5a --arms=A0,A_LANG,A_MEAN
if errorlevel 1 goto :failed
node eval\scripts\stage_steering_arm_runs.js --round=phase5a --arms=A0 --replicate-of=A0 --replicate-cells=8
if errorlevel 1 goto :failed

echo [2/6] baselines on the live instrument
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5a-A0 --instrument=v3 --workers=2 --max-calls=24
if errorlevel 1 goto :failed

echo [3/6] replicate pairs (the noise floor)
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5a-A0r2 --instrument=v3 --workers=2 --max-calls=24
if errorlevel 1 goto :failed

echo [4/6] A_LANG
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5a-A_LANG --instrument=v3 --workers=2 --max-calls=24
if errorlevel 1 goto :failed

echo [5/6] A_MEAN
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5a-A_MEAN --instrument=v3 --workers=2 --max-calls=24
if errorlevel 1 goto :failed

echo [6/6] decision
node eval\scripts\decide_steering_arms.js --round=phase5a ^
  --arms-file=eval/steering/arms_phase5a_small_models.json ^
  --baseline=A0 --baseline-replicate=A0r2 --candidates=A_LANG,A_MEAN ^
  --selection-families=index-translate-9b,translategemma-12b ^
  --rule=ladder --holm-n=32 ^
  --lint-record=eval/reports/steering_arms_lint_arms_phase5a_small_models.json ^
  --shipping=nr:index-translate-9b,nr:translategemma-12b,io:index-translate-9b,io:translategemma-12b,bh:index-translate-9b,bh:translategemma-12b,dz:index-translate-9b,dz:translategemma-12b,os:index-translate-9b,os:translategemma-12b,rn:index-translate-9b,rn:translategemma-12b,bo:index-translate-9b,bo:translategemma-12b,an:index-translate-9b,an:translategemma-12b ^
  --out-suffix=phase5a
if errorlevel 1 goto :failed

echo.
echo phase5a complete: decision at eval\reports\steering_phase5a_decision_phase5a.json
exit /b 0

:failed
echo.
echo phase5a FAILED. Window stays open 60 seconds so the reason can be read.
timeout /t 60 >nul
exit /b 1
