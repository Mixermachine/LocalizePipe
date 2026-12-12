@echo off
REM Wave 3: Bambara (bm, bm-Latn, bm-Nkoo) and Serbian (sr, sr-Cyrl, sr-Latn), both families, three shapes.
REM cnr-Cyrl stays excluded by policy and is named nowhere. `de` is the floor donor for both families.
cd /d "%~dp0..\.."
title Multiscript wave 3 (Bambara + Serbian)

node eval\scripts\seed_round_from_translations.js --round=ms3 --arm=A0 --from=regen-2026-12-04 --cells=bm:index-translate-9b,bm:translategemma-12b,bm-Latn:index-translate-9b,bm-Latn:translategemma-12b,bm-Nkoo:index-translate-9b,bm-Nkoo:translategemma-12b,sr:index-translate-9b,sr:translategemma-12b,sr-Cyrl:index-translate-9b,sr-Cyrl:translategemma-12b,sr-Latn:index-translate-9b,sr-Latn:translategemma-12b,de:index-translate-9b,de:translategemma-12b
node eval\scripts\stage_steering_arm_runs.js --round=ms3 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms3 --arms=A0 --replicate-of=A0 --replicate-cells=14 --restage

echo === baselines and donors (14 cells each tree)
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms3-A0 --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms3-A0r2 --instrument=v3 --workers=2 --max-calls=14

echo === translate the three shapes (local, free)
call eval\scripts\run_measure_steering_visible.bat --round=ms3 --arms-file=eval/steering/arms_ms3_cand.json --families=index-translate-9b,translategemma-12b --targets=bm,bm-Latn,bm-Nkoo,sr,sr-Cyrl,sr-Latn --generate-timeout-ms=150000

echo === judge the shapes
node eval\scripts\stage_steering_arm_runs.js --round=ms3 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms3-T1a --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms3-T1b --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms3-T1c --instrument=v3 --workers=2 --max-calls=14

echo.
echo wave 3 done.
ping -n 31 127.0.0.1 >nul
exit /b 0
