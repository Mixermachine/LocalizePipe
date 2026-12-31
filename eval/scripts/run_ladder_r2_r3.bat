@echo off
REM Execution ladder R2 and R3 (plan 11.10). Each round: translate candidates, stage, judge, decide. Sequential.
cd /d "%~dp0..\.."
title Ladder R2+R3 (os/bh currency, an on 12b)

echo === R2: os and bh on 9b with the currency-preserving arm
call eval\scripts\run_measure_steering_visible.bat --round=phase5c --arms-file=eval/steering/arms_phase5c_cur_os_bh.json --families=index-translate-9b --targets=os,bh
if errorlevel 1 goto :failed
node eval\scripts\stage_steering_arm_runs.js --round=phase5c --arms=A_CUR
if errorlevel 1 goto :failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5c-A_CUR --instrument=v3 --workers=2 --max-calls=6
if errorlevel 1 goto :failed
node eval\scripts\decide_steering_arms.js --round=phase5c --arms-file=eval/steering/arms_phase5c_cur_os_bh.json --baseline=A0 --baseline-replicate=A0r2 --arm-round=A0:phase5a,A0r2:phase5a --candidates=A_CUR --selection-families=index-translate-9b --rule=ladder --holm-n=2 --lint-record=eval/reports/steering_arms_lint_arms_phase5c_cur_os_bh.json --shipping=os:index-translate-9b,bh:index-translate-9b --out-suffix=phase5c
if errorlevel 1 goto :failed

echo === R3: the accepted an/9b text on an/12b
call eval\scripts\run_measure_steering_visible.bat --round=phase5d --arms-file=eval/steering/arms_phase5d_an12b.json --families=translategemma-12b --targets=an
if errorlevel 1 goto :failed
node eval\scripts\stage_steering_arm_runs.js --round=phase5d --arms=A_LANG
if errorlevel 1 goto :failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5d-A_LANG --instrument=v3 --workers=1 --max-calls=3
if errorlevel 1 goto :failed
node eval\scripts\decide_steering_arms.js --round=phase5d --arms-file=eval/steering/arms_phase5d_an12b.json --baseline=A0 --baseline-replicate=A0r2 --arm-round=A0:phase5a,A0r2:phase5a --candidates=A_LANG --selection-families=translategemma-12b --rule=ladder --holm-n=1 --lint-record=eval/reports/steering_arms_lint_arms_phase5d_an12b.json --shipping=an:translategemma-12b --out-suffix=phase5d
if errorlevel 1 goto :failed

echo.
echo ladder R2 and R3 complete.
exit /b 0

:failed
echo.
echo ladder R2/R3 FAILED. Window stays open 60 seconds.
timeout /t 60 >nul
exit /b 1
