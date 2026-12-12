@echo off
REM 8-hour broadening run, three pre-registered waves of six cells (holmN 6 per wave).
REM Explicit per-wave commands: a batch subroutine with %CELLS::=,% substitution silently produced a bad
REM --targets value and killed wave e before it translated anything.
cd /d "%~dp0..\.."
title Broadening run (waves e, f, g)

echo ================= phase5e: script-defect cells =================
node eval\scripts\seed_round_from_translations.js --round=phase5e --arm=A0 --from=regen-2026-12-04 --cells=sd-Deva:translategemma-12b,ia:index-translate-9b,pa-Arab:translategemma-12b,yi:index-translate-9b,ji:index-translate-9b,sn:index-translate-9b
node eval\scripts\stage_steering_arm_runs.js --round=phase5e --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=phase5e --arms=A0 --replicate-of=A0 --replicate-cells=6 --restage
call eval\scripts\run_measure_steering_visible.bat --round=phase5e --arms-file=eval/steering/arms_phase5e_broad.json --families=translategemma-12b,index-translate-9b --targets=sd-Deva,ia,pa-Arab,yi,ji,sn
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5e-A0 --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5e-A0r2 --instrument=v3 --workers=2 --max-calls=12
node eval\scripts\stage_steering_arm_runs.js --round=phase5e --arms=A_LANG,A_MEAN
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5e-A_LANG --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5e-A_MEAN --instrument=v3 --workers=2 --max-calls=12
node eval\scripts\decide_steering_arms.js --round=phase5e --arms-file=eval/steering/arms_phase5e_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_LANG,A_MEAN --selection-families=translategemma-12b,index-translate-9b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5e_broad.json --shipping=sd-Deva:translategemma-12b,ia:index-translate-9b,pa-Arab:translategemma-12b,yi:index-translate-9b,ji:index-translate-9b,sn:index-translate-9b --out-suffix=phase5e

echo ================= phase5f: meaning-dominant 12b =================
node eval\scripts\seed_round_from_translations.js --round=phase5f --arm=A0 --from=regen-2026-12-04 --cells=se:translategemma-12b,cv:translategemma-12b,mi:translategemma-12b,ji:translategemma-12b,ckb:translategemma-12b,mg:translategemma-12b
node eval\scripts\stage_steering_arm_runs.js --round=phase5f --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=phase5f --arms=A0 --replicate-of=A0 --replicate-cells=6 --restage
call eval\scripts\run_measure_steering_visible.bat --round=phase5f --arms-file=eval/steering/arms_phase5f_broad.json --families=translategemma-12b --targets=se,cv,mi,ji,ckb,mg
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5f-A0 --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5f-A0r2 --instrument=v3 --workers=2 --max-calls=12
node eval\scripts\stage_steering_arm_runs.js --round=phase5f --arms=A_MEAN
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5f-A_MEAN --instrument=v3 --workers=2 --max-calls=12
node eval\scripts\decide_steering_arms.js --round=phase5f --arms-file=eval/steering/arms_phase5f_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_MEAN --selection-families=translategemma-12b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5f_broad.json --shipping=se:translategemma-12b,cv:translategemma-12b,mi:translategemma-12b,ji:translategemma-12b,ckb:translategemma-12b,mg:translategemma-12b --out-suffix=phase5f

echo ================= phase5g: meaning-dominant 12b =================
node eval\scripts\seed_round_from_translations.js --round=phase5g --arm=A0 --from=regen-2026-12-04 --cells=so:translategemma-12b,dv:translategemma-12b,si:translategemma-12b,as:translategemma-12b,cy:translategemma-12b,ug:translategemma-12b
node eval\scripts\stage_steering_arm_runs.js --round=phase5g --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=phase5g --arms=A0 --replicate-of=A0 --replicate-cells=6 --restage
call eval\scripts\run_measure_steering_visible.bat --round=phase5g --arms-file=eval/steering/arms_phase5g_broad.json --families=translategemma-12b --targets=so,dv,si,as,cy,ug
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5g-A0 --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5g-A0r2 --instrument=v3 --workers=2 --max-calls=12
node eval\scripts\stage_steering_arm_runs.js --round=phase5g --arms=A_MEAN
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5g-A_MEAN --instrument=v3 --workers=2 --max-calls=12
node eval\scripts\decide_steering_arms.js --round=phase5g --arms-file=eval/steering/arms_phase5g_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_MEAN --selection-families=translategemma-12b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5g_broad.json --shipping=so:translategemma-12b,dv:translategemma-12b,si:translategemma-12b,as:translategemma-12b,cy:translategemma-12b,ug:translategemma-12b --out-suffix=phase5g

echo.
echo broadening run complete (decisions above, non-zero exits reported not fatal).
timeout /t 30 >nul
exit /b 0
