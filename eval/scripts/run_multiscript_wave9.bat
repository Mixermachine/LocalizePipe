@echo off
REM Wave 9: Hausa (ha, ha-Arab), Somali (so, so-Arab), Wolof (wo, wo-Arab).
REM One family per measure call (state rule 18). Script tags are seeded from the msbase2 RUN tree (rule 19).
cd /d "%~dp0..\.."
title Multiscript wave 9 (Hausa + Somali + Wolof)

node eval\scripts\seed_round_from_translations.js --round=ms9 --arm=A0 --from=regen-2026-12-04 --cells=ha:index-translate-9b,ha:translategemma-12b,so:index-translate-9b,so:translategemma-12b,wo:index-translate-9b,wo:translategemma-12b,de:index-translate-9b,de:translategemma-12b
node eval\scripts\seed_round_from_translations.js --round=ms9 --arm=A0 --from=steering-msbase2-A0 --cells=ha-Arab:index-translate-9b,ha-Arab:translategemma-12b,so-Arab:index-translate-9b,so-Arab:translategemma-12b,wo-Arab:index-translate-9b,wo-Arab:translategemma-12b
node eval\scripts\multiscript_preflight.js --round=ms9
if errorlevel 1 (

  echo preflight failed - not spending a call

  ping -n 21 127.0.0.1 >nul

  exit /b 1

)

node eval\scripts\stage_steering_arm_runs.js --round=ms9 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms9 --arms=A0 --replicate-of=A0 --replicate-cells=16 --restage

call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-A0 --instrument=v3 --workers=2 --max-calls=16
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-A0r2 --instrument=v3 --workers=2 --max-calls=16

call eval\scripts\run_measure_steering_visible.bat --round=ms9 --arms-file=eval/steering/arms_ms9_cand.json --families=index-translate-9b --targets=ha,ha-Arab,so,so-Arab,wo,wo-Arab --generate-timeout-ms=180000
call eval\scripts\run_measure_steering_visible.bat --round=ms9 --arms-file=eval/steering/arms_ms9_cand.json --families=translategemma-12b --targets=ha,ha-Arab,so,so-Arab,wo,wo-Arab --generate-timeout-ms=180000

node eval\scripts\stage_steering_arm_runs.js --round=ms9 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-T1a --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-T1b --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms9-T1c --instrument=v3 --workers=2 --max-calls=12

echo.
echo wave 9 done.
ping -n 31 127.0.0.1 >nul
exit /b 0
