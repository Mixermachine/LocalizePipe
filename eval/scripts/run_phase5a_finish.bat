@echo off
REM phase5a finish: the first chain stopped because one cell (translategemma-12b/dz) failed 3 judgements on an
REM invalid v3 response. Resume: judge the remaining arm, retry the failed cell once more, then decide.
cd /d "%~dp0..\.."
title Phase5a finish (A_MEAN, A_LANG retry, decide)

echo [1/3] A_MEAN
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5a-A_MEAN --instrument=v3 --workers=2 --max-calls=24
if errorlevel 1 echo note: A_MEAN pool reported failures, continuing to the decision

echo [2/3] A_LANG retry for the cell that failed on an invalid response
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5a-A_LANG --instrument=v3 --workers=1 --max-calls=3
if errorlevel 1 echo note: A_LANG retry did not clear the cell

echo [3/3] decision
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
echo phase5a decision written.
exit /b 0

:failed
echo.
echo phase5a decision FAILED. Window stays open 60 seconds.
timeout /t 60 >nul
exit /b 1
