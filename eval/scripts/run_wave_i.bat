@echo off
REM Wave i: bare target-language anchor (no completeness request) on six wrong_language-dominant cells.
cd /d "%~dp0..\.."
title Wave i anchor-only arm

node eval\scripts\seed_round_from_translations.js --round=phase5i --arm=A0 --from=regen-2026-12-04 --cells=lu:index-translate-9b,na:index-translate-9b,sc:index-translate-9b,za:index-translate-9b,tw:index-translate-9b,lu:translategemma-12b
node eval\scripts\stage_steering_arm_runs.js --round=phase5i --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=phase5i --arms=A0 --replicate-of=A0 --replicate-cells=6 --restage

call eval\scripts\run_measure_steering_visible.bat --round=phase5i --arms-file=eval/steering/arms_phase5i_cand.json --families=index-translate-9b --targets=lu,na,sc,za,tw --generate-timeout-ms=150000
call eval\scripts\run_measure_steering_visible.bat --round=phase5i --arms-file=eval/steering/arms_phase5i_cand.json --families=translategemma-12b --targets=lu --generate-timeout-ms=150000

call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5i-A0 --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5i-A0r2 --instrument=v3 --workers=2 --max-calls=12

node eval\scripts\stage_steering_arm_runs.js --round=phase5i --arms=A_ANCHOR
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5i-A_ANCHOR --instrument=v3 --workers=2 --max-calls=12

node eval\scripts\decide_steering_arms.js --round=phase5i --arms-file=eval/steering/arms_phase5i_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_ANCHOR --selection-families=index-translate-9b,translategemma-12b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5i_broad.json --shipping=lu:index-translate-9b,na:index-translate-9b,sc:index-translate-9b,za:index-translate-9b,tw:index-translate-9b,lu:translategemma-12b --out-suffix=phase5i

echo.
echo wave i complete.
timeout /t 30 >nul
exit /b 0
