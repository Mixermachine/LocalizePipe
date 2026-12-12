@echo off
REM Waves g(remainder)/h/i. `measure` now stops a cell after three failed attempts on one row instead of
REM retrying that row forever, so a badly-behaved cell costs a minute and the round continues.
cd /d "%~dp0..\.."
title Waves g-remainder/h/i

echo === phase5g remainder (dv restarts and will stall out, then so/si/as/cy/ug)
call eval\scripts\run_measure_steering_visible.bat --round=phase5g --arms-file=eval/steering/arms_phase5g_cand.json --families=translategemma-12b --targets=so,dv,si,as,cy,ug --generate-timeout-ms=150000
node eval\scripts\stage_steering_arm_runs.js --round=phase5g --arms=A_MEAN
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5g-A_MEAN --instrument=v3 --workers=2 --max-calls=12
node eval\scripts\decide_steering_arms.js --round=phase5g --arms-file=eval/steering/arms_phase5g_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_MEAN --selection-families=translategemma-12b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5g_broad.json --shipping=so:translategemma-12b,dv:translategemma-12b,si:translategemma-12b,as:translategemma-12b,cy:translategemma-12b,ug:translategemma-12b --out-suffix=phase5g

echo === phase5h
call eval\scripts\run_wave_h.bat

echo === phase5i
call eval\scripts\run_wave_i.bat

echo.
echo waves complete.
timeout /t 30 >nul
exit /b 0
