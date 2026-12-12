@echo off
REM Waves e/f/g, second attempt. The first attempt put A0 in the measure arms file, so measure tried to re-translate
REM the seeded baseline, hit the directive-freeze check and aborted before writing any candidate cell.
REM Candidate arms are now in their own files; A0 lives only in the seeded trees.
cd /d "%~dp0..\.."
title Broadening waves e/f/g (candidates only)

echo ================= phase5e candidates =================
call eval\scripts\run_measure_steering_visible.bat --round=phase5e --arms-file=eval/steering/arms_phase5e_cand.json --families=translategemma-12b,index-translate-9b --targets=sd-Deva,ia,pa-Arab,yi,ji,sn
node eval\scripts\stage_steering_arm_runs.js --round=phase5e --arms=A_LANG,A_MEAN
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5e-A_LANG --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5e-A_MEAN --instrument=v3 --workers=2 --max-calls=12
node eval\scripts\decide_steering_arms.js --round=phase5e --arms-file=eval/steering/arms_phase5e_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_LANG,A_MEAN --selection-families=translategemma-12b,index-translate-9b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5e_broad.json --shipping=sd-Deva:translategemma-12b,ia:index-translate-9b,pa-Arab:translategemma-12b,yi:index-translate-9b,ji:index-translate-9b,sn:index-translate-9b --out-suffix=phase5e

echo ================= phase5f candidates =================
call eval\scripts\run_measure_steering_visible.bat --round=phase5f --arms-file=eval/steering/arms_phase5f_cand.json --families=translategemma-12b --targets=se,cv,mi,ji,ckb,mg
node eval\scripts\stage_steering_arm_runs.js --round=phase5f --arms=A_MEAN
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5f-A_MEAN --instrument=v3 --workers=2 --max-calls=12
node eval\scripts\decide_steering_arms.js --round=phase5f --arms-file=eval/steering/arms_phase5f_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_MEAN --selection-families=translategemma-12b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5f_broad.json --shipping=se:translategemma-12b,cv:translategemma-12b,mi:translategemma-12b,ji:translategemma-12b,ckb:translategemma-12b,mg:translategemma-12b --out-suffix=phase5f

echo ================= phase5g candidates =================
call eval\scripts\run_measure_steering_visible.bat --round=phase5g --arms-file=eval/steering/arms_phase5g_cand.json --families=translategemma-12b --targets=so,dv,si,as,cy,ug
node eval\scripts\stage_steering_arm_runs.js --round=phase5g --arms=A_MEAN
call eval\scripts\run_judge_steering_visible.bat --run=steering-phase5g-A_MEAN --instrument=v3 --workers=2 --max-calls=12
node eval\scripts\decide_steering_arms.js --round=phase5g --arms-file=eval/steering/arms_phase5g_broad.json --baseline=A0 --baseline-replicate=A0r2 --candidates=A_MEAN --selection-families=translategemma-12b --rule=ladder --lint-record=eval/reports/steering_arms_lint_arms_phase5g_broad.json --shipping=so:translategemma-12b,dv:translategemma-12b,si:translategemma-12b,as:translategemma-12b,cy:translategemma-12b,ug:translategemma-12b --out-suffix=phase5g

echo.
echo waves complete.
timeout /t 30 >nul
exit /b 0
