@echo off
REM Wave 6: Turkmen (tk, tk-Latn) and Uzbek (uz, uz-Latn). Baselines carried from regen-2026-12-04.
REM tk-Cyrl and uz-Arab / uz-Cyrl are new tags and wait for the no-directive baseline round.
cd /d "%~dp0..\.."
title Multiscript wave 6 (Turkmen + Uzbek)

node eval\scripts\seed_round_from_translations.js --round=ms6 --arm=A0 --from=regen-2026-12-04 --cells=tk:index-translate-9b,tk:translategemma-12b,tk-Latn:index-translate-9b,tk-Latn:translategemma-12b,uz:index-translate-9b,uz:translategemma-12b,uz-Latn:index-translate-9b,uz-Latn:translategemma-12b,de:index-translate-9b,de:translategemma-12b
node eval\scripts\stage_steering_arm_runs.js --round=ms6 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms6 --arms=A0 --replicate-of=A0 --replicate-cells=10 --restage

call eval\scripts\run_judge_steering_visible.bat --run=steering-ms6-A0 --instrument=v3 --workers=2 --max-calls=10
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms6-A0r2 --instrument=v3 --workers=2 --max-calls=10

call eval\scripts\run_measure_steering_visible.bat --round=ms6 --arms-file=eval/steering/arms_ms6_cand.json --families=index-translate-9b,translategemma-12b --targets=tk,tk-Latn,uz,uz-Latn --generate-timeout-ms=150000

node eval\scripts\stage_steering_arm_runs.js --round=ms6 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms6-T1a --instrument=v3 --workers=2 --max-calls=10
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms6-T1b --instrument=v3 --workers=2 --max-calls=10
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms6-T1c --instrument=v3 --workers=2 --max-calls=10

echo.
echo wave 5 done.
ping -n 31 127.0.0.1 >nul
exit /b 0
