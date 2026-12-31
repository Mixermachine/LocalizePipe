@echo off
REM Wave 12: Pali (pi, pi-Deva, pi-Mymr, pi-Sinh, pi-Thai) and Mundari (unr-Beng, unr-Deva).
REM Bare pi and unr-Deva come from regen; the script tags from the msbase2 RUN tree (rule 19).
cd /d "%~dp0..\.."
title Multiscript wave 12 (Pali + Mundari)

node eval\scripts\seed_round_from_translations.js --round=ms12 --arm=A0 --from=regen-2026-12-04 --cells=pi:index-translate-9b,pi:translategemma-12b,unr-Deva:index-translate-9b,unr-Deva:translategemma-12b,de:index-translate-9b,de:translategemma-12b
node eval\scripts\seed_round_from_translations.js --round=ms12 --arm=A0 --from=steering-msbase2-A0 --cells=pi-Deva:index-translate-9b,pi-Deva:translategemma-12b,pi-Mymr:index-translate-9b,pi-Mymr:translategemma-12b,pi-Sinh:index-translate-9b,pi-Sinh:translategemma-12b,pi-Thai:index-translate-9b,pi-Thai:translategemma-12b,unr-Beng:index-translate-9b,unr-Beng:translategemma-12b
node eval\scripts\multiscript_preflight.js --round=ms12
if errorlevel 1 (

  echo preflight failed - not spending a call

  ping -n 21 127.0.0.1 >nul

  exit /b 1

)

node eval\scripts\stage_steering_arm_runs.js --round=ms12 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms12 --arms=A0 --replicate-of=A0 --replicate-cells=16 --restage

call eval\scripts\run_judge_steering_visible.bat --run=steering-ms12-A0 --instrument=v3 --workers=2 --max-calls=16
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms12-A0r2 --instrument=v3 --workers=2 --max-calls=16

call eval\scripts\run_measure_steering_visible.bat --round=ms12 --arms-file=eval/steering/arms_ms12_cand.json --families=index-translate-9b --targets=pi,pi-Deva,pi-Mymr,pi-Sinh,pi-Thai,unr-Beng,unr-Deva --generate-timeout-ms=240000
call eval\scripts\run_measure_steering_visible.bat --round=ms12 --arms-file=eval/steering/arms_ms12_cand.json --families=translategemma-12b --targets=pi,pi-Deva,pi-Mymr,pi-Sinh,pi-Thai,unr-Beng,unr-Deva --generate-timeout-ms=240000

node eval\scripts\stage_steering_arm_runs.js --round=ms12 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms12-T1a --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms12-T1b --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms12-T1c --instrument=v3 --workers=2 --max-calls=14

echo.
echo wave 12 done.
ping -n 31 127.0.0.1 >nul
exit /b 0
