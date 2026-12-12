@echo off
REM Wave 1 of the multi-script round: ks and ks-Deva on both model families, three shapes each.
REM 12 candidate cells (3 shapes x 2 tags x 2 families). Baselines are carried from regen-2026-12-04.
cd /d "%~dp0..\.."
title Multiscript wave 1 (ks / ks-Deva)

echo === seed baselines for the two tags on both families
node eval\scripts\seed_round_from_translations.js --round=ms1 --arm=A0 --from=regen-2026-12-04 --cells=ks:index-translate-9b,ks:translategemma-12b,ks-Deva:index-translate-9b,ks-Deva:translategemma-12b
node eval\scripts\stage_steering_arm_runs.js --round=ms1 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms1 --arms=A0 --replicate-of=A0 --replicate-cells=4 --restage

echo === translate the three shapes (local, free)
call eval\scripts\run_measure_steering_visible.bat --round=ms1 --arms-file=eval/steering/arms_multiscript_attempts.json --families=index-translate-9b,translategemma-12b --targets=ks,ks-Deva --generate-timeout-ms=150000

echo === judge baselines (noise floor) and the three shapes
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms1-A0 --instrument=v3 --workers=2 --max-calls=8
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms1-A0r2 --instrument=v3 --workers=2 --max-calls=8
node eval\scripts\stage_steering_arm_runs.js --round=ms1 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms1-T1a --instrument=v3 --workers=2 --max-calls=8
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms1-T1b --instrument=v3 --workers=2 --max-calls=8
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms1-T1c --instrument=v3 --max-calls=8 --workers=2

echo.
echo wave 1 staged and judged.
ping -n 31 127.0.0.1 >nul
exit /b 0
