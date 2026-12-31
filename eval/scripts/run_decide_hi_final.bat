@echo off
REM The chain judged the wave-i baselines and stopped with two wave-h candidate cells unjudged (or, tk invalid).
REM Judge those two, then decide both waves. Two calls, no re-measurement.
cd /d "%~dp0..\.."
title Decide h and i (final)

call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5h-A_ROLE --instrument=v3 --workers=1 --max-calls=2
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5h-B_UI --instrument=v3 --workers=1 --max-calls=2

node eval\scripts\decide_steering_arms.js --round=phase5h --arms-file=eval/steering/arms_phase5h_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_ROLE,B_UI --selection-families=translategemma-12b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5h_broad.json --shipping=ku-Latn:translategemma-12b,or:translategemma-12b,ga:translategemma-12b,st:translategemma-12b,tk:translategemma-12b,xh:translategemma-12b --out-suffix=phase5h

node eval\scripts\decide_steering_arms.js --round=phase5i --arms-file=eval/steering/arms_phase5i_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_ANCHOR --selection-families=index-translate-9b,translategemma-12b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5i_broad.json --shipping=lu:index-translate-9b,na:index-translate-9b,sc:index-translate-9b,za:index-translate-9b,tw:index-translate-9b,lu:translategemma-12b --out-suffix=phase5i

echo.
echo decisions written.
timeout /t 30 >nul
exit /b 0
