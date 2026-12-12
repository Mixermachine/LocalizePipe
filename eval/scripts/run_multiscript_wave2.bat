@echo off
REM Wave 2: Sindhi, all five tags (sd, sd-Arab, sd-Deva, sd-Khoj, sd-Sind) on both families, three shapes.
REM 30 candidate cells. Baselines carried where they exist; sd-Khoj and sd-Sind are new tags and need a baseline pass.
REM `de` is seeded as a floor donor for both families: the wave's own baselines may all fail, and the ladder needs one
REM row-paired cell per family to measure the noise floor.
cd /d "%~dp0..\.."
title Multiscript wave 2 (Sindhi)

node eval\scripts\seed_round_from_translations.js --round=ms2 --arm=A0 --from=regen-2026-12-04 --cells=sd:index-translate-9b,sd:translategemma-12b,sd-Arab:index-translate-9b,sd-Arab:translategemma-12b,sd-Deva:index-translate-9b,sd-Deva:translategemma-12b,de:index-translate-9b,de:translategemma-12b
node eval\scripts\stage_steering_arm_runs.js --round=ms2 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms2 --arms=A0 --replicate-of=A0 --replicate-cells=12 --restage

echo === baselines and donors
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms2-A0 --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms2-A0r2 --instrument=v3 --workers=2 --max-calls=12

echo === translate the three shapes (local, free)
call eval\scripts\run_measure_steering_visible.bat --round=ms2 --arms-file=eval/steering/arms_ms2.json --families=index-translate-9b,translategemma-12b --targets=sd,sd-Arab,sd-Deva,sd-Khoj,sd-Sind --generate-timeout-ms=150000

echo === judge the three shapes
node eval\scripts\stage_steering_arm_runs.js --round=ms2 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms2-T1a --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms2-T1b --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms2-T1c --instrument=v3 --workers=2 --max-calls=14

echo.
echo wave 2 staged and judged; decision follows in the next turn.
ping -n 31 127.0.0.1 >nul
exit /b 0
