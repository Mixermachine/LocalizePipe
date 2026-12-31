@echo off
REM Wave 5: Kurdish (ku, ku-Latn) and Inuktitut (iu, iu-Cans). Baselines carried from regen-2026-12-04.
REM ku-Arab / ku-Cyrl / ku-Yezi / iu-Latn are new tags and wait for the no-directive baseline round.
cd /d "%~dp0..\.."
title Multiscript wave 5 (Kurdish + Inuktitut)

node eval\scripts\seed_round_from_translations.js --round=ms5 --arm=A0 --from=regen-2026-12-04 --cells=ku:index-translate-9b,ku:translategemma-12b,ku-Latn:index-translate-9b,ku-Latn:translategemma-12b,iu:index-translate-9b,iu:translategemma-12b,iu-Cans:index-translate-9b,iu-Cans:translategemma-12b,de:index-translate-9b,de:translategemma-12b
node eval\scripts\stage_steering_arm_runs.js --round=ms5 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms5 --arms=A0 --replicate-of=A0 --replicate-cells=10 --restage

call eval\scripts\run_judge_steering_visible.bat --run=steering-ms5-A0 --instrument=v3 --workers=2 --max-calls=10
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms5-A0r2 --instrument=v3 --workers=2 --max-calls=10

call eval\scripts\run_measure_steering_visible.bat --round=ms5 --arms-file=eval/steering/arms_ms5_cand.json --families=index-translate-9b,translategemma-12b --targets=ku,ku-Latn,iu,iu-Cans --generate-timeout-ms=150000

node eval\scripts\stage_steering_arm_runs.js --round=ms5 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms5-T1a --instrument=v3 --workers=2 --max-calls=10
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms5-T1b --instrument=v3 --workers=2 --max-calls=10
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms5-T1c --instrument=v3 --workers=2 --max-calls=10

echo.
echo wave 5 done.
ping -n 31 127.0.0.1 >nul
exit /b 0
