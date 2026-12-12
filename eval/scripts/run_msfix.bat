@echo off
REM Re-measure the four tags whose shipped directive is 34+ words: sd-Deva, ku-Latn, tk-Latn, uz.
REM Their first pass used shapes shorter than baseline+3, so the budget gate rejected them mechanically.
cd /d "%~dp0..\.."
title Multiscript fix round (long-directive tags)

node eval\scripts\seed_round_from_translations.js --round=msfix --arm=A0 --from=regen-2026-12-04 --cells=sd-Deva:index-translate-9b,sd-Deva:translategemma-12b,ku-Latn:index-translate-9b,ku-Latn:translategemma-12b,tk-Latn:index-translate-9b,tk-Latn:translategemma-12b,uz:index-translate-9b,uz:translategemma-12b
node eval\scripts\stage_steering_arm_runs.js --round=msfix --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=msfix --arms=A0 --replicate-of=A0 --replicate-cells=8 --restage

call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-A0 --instrument=v3 --workers=2 --max-calls=8
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-A0r2 --instrument=v3 --workers=2 --max-calls=8

call eval\scripts\run_measure_steering_visible.bat --round=msfix --arms-file=eval/steering/arms_msfix_cand.json --families=index-translate-9b,translategemma-12b --targets=sd-Deva,ku-Latn,tk-Latn,uz --generate-timeout-ms=150000

node eval\scripts\stage_steering_arm_runs.js --round=msfix --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-T1a --instrument=v3 --workers=2 --max-calls=8
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-T1b --instrument=v3 --workers=2 --max-calls=8
call eval\scripts\run_judge_steering_visible.bat --run=steering-msfix-T1c --instrument=v3 --workers=2 --max-calls=8

echo.
echo fix round done.
timeout /t 30 >nul
exit /b 0
