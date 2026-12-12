@echo off
REM Waves h and i: baselines now carry proven provenance. Judge the missing baseline cells, the two invalid
REM candidate cells in wave h, the wave-i baselines and their replicates, then decide both waves.
REM holmN stays 6 for each wave: a delayed baseline does not create a new family.
cd /d "%~dp0..\.."
title Decide waves h and i

echo === phase5h baselines (or is new, six cells total)
node eval\scripts\stage_steering_arm_runs.js --round=phase5h --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=phase5h --arms=A0 --replicate-of=A0 --replicate-cells=6 --restage
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5h-A0 --instrument=v3 --workers=2 --max-calls=6
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5h-A0r2 --instrument=v3 --workers=2 --max-calls=6

echo === phase5h candidates (or, tk were missing or invalid)
node eval\scripts\stage_steering_arm_runs.js --round=phase5h --arms=A_ROLE,B_UI
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5h-A_ROLE --instrument=v3 --workers=2 --max-calls=6
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5h-B_UI --instrument=v3 --workers=2 --max-calls=6

node eval\scripts\decide_steering_arms.js --round=phase5h --arms-file=eval/steering/arms_phase5h_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_ROLE,B_UI --selection-families=translategemma-12b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5h_broad.json --shipping=ku-Latn:translategemma-12b,or:translategemma-12b,ga:translategemma-12b,st:translategemma-12b,tk:translategemma-12b,xh:translategemma-12b --out-suffix=phase5h

echo === phase5i baselines (six cells) and replicates
node eval\scripts\stage_steering_arm_runs.js --round=phase5i --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=phase5i --arms=A0 --replicate-of=A0 --replicate-cells=6 --restage
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5i-A0 --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5i-A0r2 --instrument=v3 --workers=2 --max-calls=12

node eval\scripts\decide_steering_arms.js --round=phase5i --arms-file=eval/steering/arms_phase5i_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_ANCHOR --selection-families=index-translate-9b,translategemma-12b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5i_broad.json --shipping=lu:index-translate-9b,na:index-translate-9b,sc:index-translate-9b,za:index-translate-9b,tw:index-translate-9b,lu:translategemma-12b --out-suffix=phase5i

echo.
echo waves h and i decided.
timeout /t 30 >nul
exit /b 0
