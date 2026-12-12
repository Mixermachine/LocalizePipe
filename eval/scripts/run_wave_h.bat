@echo off
REM Wave h: role-and-scope (ku-Latn, or) and UI-role (ga, st, tk, xh) arms on translategemma-12b.
REM Arms come from the Kimi review: the 12b failures are neighbour capture (fluent output in Hindi/Zulu/Spanish),
REM so these arms bind semantics and screen role instead of demanding full clause coverage.
cd /d "%~dp0..\.."
title Wave h (12b role/UI arms)

node eval\scripts\seed_round_from_translations.js --round=phase5h --arm=A0 --from=regen-2026-12-04 --cells=ku-Latn:translategemma-12b,or:translategemma-12b,ga:translategemma-12b,st:translategemma-12b,tk:translategemma-12b,xh:translategemma-12b
node eval\scripts\stage_steering_arm_runs.js --round=phase5h --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=phase5h --arms=A0 --replicate-of=A0 --replicate-cells=6 --restage

call eval\scripts\run_measure_steering_visible.bat --round=phase5h --arms-file=eval/steering/arms_phase5h_cand.json --families=translategemma-12b --targets=ku-Latn,or,ga,st,tk,xh

call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5h-A0 --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5h-A0r2 --instrument=v3 --workers=2 --max-calls=12

node eval\scripts\stage_steering_arm_runs.js --round=phase5h --arms=A_ROLE,B_UI
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5h-A_ROLE --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5h-B_UI --instrument=v3 --workers=2 --max-calls=12

node eval\scripts\decide_steering_arms.js --round=phase5h --arms-file=eval/steering/arms_phase5h_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_ROLE,B_UI --selection-families=translategemma-12b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5h_broad.json --shipping=ku-Latn:translategemma-12b,or:translategemma-12b,ga:translategemma-12b,st:translategemma-12b,tk:translategemma-12b,xh:translategemma-12b --out-suffix=phase5h

echo.
echo wave h complete.
timeout /t 30 >nul
exit /b 0
