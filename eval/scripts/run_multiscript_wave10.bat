@echo off
REM Wave 10: Fulfulde (ff, ff-Adlm, ff-Arab), Malay (mg, mg-Arab), Kazakh (kk, kk-Arab).
REM One family per measure call (rule 18); script-tag baselines come from the msbase2 RUN tree (rule 19).
cd /d "%~dp0..\.."
title Multiscript wave 10 (Fulfulde + Malay + Kazakh)

node eval\scripts\seed_round_from_translations.js --round=ms10 --arm=A0 --from=regen-2026-12-04 --cells=ff:index-translate-9b,ff:translategemma-12b,mg:index-translate-9b,mg:translategemma-12b,kk:index-translate-9b,kk:translategemma-12b,de:index-translate-9b,de:translategemma-12b
node eval\scripts\seed_round_from_translations.js --round=ms10 --arm=A0 --from=steering-msbase2-A0 --cells=ff-Adlm:index-translate-9b,ff-Adlm:translategemma-12b,ff-Arab:index-translate-9b,ff-Arab:translategemma-12b,mg-Arab:index-translate-9b,mg-Arab:translategemma-12b,kk-Arab:index-translate-9b,kk-Arab:translategemma-12b
node eval\scripts\multiscript_preflight.js --round=ms10
if errorlevel 1 (

  echo preflight failed - not spending a call

  ping -n 21 127.0.0.1 >nul

  exit /b 1

)

node eval\scripts\stage_steering_arm_runs.js --round=ms10 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms10 --arms=A0 --replicate-of=A0 --replicate-cells=16 --restage

call eval\scripts\run_judge_steering_visible.bat --run=steering-ms10-A0 --instrument=v3 --workers=2 --max-calls=16
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms10-A0r2 --instrument=v3 --workers=2 --max-calls=16

call eval\scripts\run_measure_steering_visible.bat --round=ms10 --arms-file=eval/steering/arms_ms10_cand.json --families=index-translate-9b --targets=ff,ff-Adlm,ff-Arab,mg,mg-Arab,kk,kk-Arab --generate-timeout-ms=240000
call eval\scripts\run_measure_steering_visible.bat --round=ms10 --arms-file=eval/steering/arms_ms10_cand.json --families=translategemma-12b --targets=ff,ff-Adlm,ff-Arab,mg,mg-Arab,kk,kk-Arab --generate-timeout-ms=240000

node eval\scripts\stage_steering_arm_runs.js --round=ms10 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms10-T1a --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms10-T1b --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms10-T1c --instrument=v3 --workers=2 --max-calls=14

echo.
echo wave 10 done.
ping -n 31 127.0.0.1 >nul
exit /b 0
