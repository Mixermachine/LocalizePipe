@echo off
REM Wave 13: Tamazight (ber-Latn, ber-Tfng), Banjar (bjn-Arab, bjn-Latn), Montenegrin Latin (cnr, cnr-Latn).
REM ber-Tfng has no baseline anywhere yet, so the round generates one itself; every other baseline is carried.
cd /d "%~dp0..\.."
title Multiscript wave 13 (Tamazight + Banjar + Montenegrin)

node eval\scripts\seed_round_from_translations.js --round=ms13 --arm=A0 --from=regen-2026-12-04 --cells=ber-Latn:index-translate-9b,ber-Latn:translategemma-12b,bjn-Arab:index-translate-9b,bjn-Arab:translategemma-12b,bjn-Latn:index-translate-9b,bjn-Latn:translategemma-12b,cnr:index-translate-9b,cnr:translategemma-12b,cnr-Latn:index-translate-9b,cnr-Latn:translategemma-12b,de:index-translate-9b,de:translategemma-12b
node eval\scripts\multiscript_preflight.js --round=ms13
if errorlevel 1 (

  echo preflight failed - not spending a call

  ping -n 21 127.0.0.1 >nul

  exit /b 1

)


REM ber-Tfng baseline: no carried sample, so generate the empty-directive cell in this round.
call eval\scripts\run_measure_steering_visible.bat --round=ms13 --arms-file=eval/steering/arms_ms13.json --families=index-translate-9b --targets=ber-Tfng --generate-timeout-ms=200000
call eval\scripts\run_measure_steering_visible.bat --round=ms13 --arms-file=eval/steering/arms_ms13.json --families=translategemma-12b --targets=ber-Tfng --generate-timeout-ms=200000

node eval\scripts\stage_steering_arm_runs.js --round=ms13 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms13 --arms=A0 --replicate-of=A0 --replicate-cells=14 --restage

call eval\scripts\run_judge_steering_visible.bat --run=steering-ms13-A0 --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms13-A0r2 --instrument=v3 --workers=2 --max-calls=14

call eval\scripts\run_measure_steering_visible.bat --round=ms13 --arms-file=eval/steering/arms_ms13_cand.json --families=index-translate-9b --targets=ber-Latn,ber-Tfng,bjn-Arab,bjn-Latn,cnr,cnr-Latn --generate-timeout-ms=200000
call eval\scripts\run_measure_steering_visible.bat --round=ms13 --arms-file=eval/steering/arms_ms13_cand.json --families=translategemma-12b --targets=ber-Latn,ber-Tfng,bjn-Arab,bjn-Latn,cnr,cnr-Latn --generate-timeout-ms=200000

node eval\scripts\stage_steering_arm_runs.js --round=ms13 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms13-T1a --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms13-T1b --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms13-T1c --instrument=v3 --workers=2 --max-calls=12

echo.
echo wave 13 done.
ping -n 31 127.0.0.1 >nul
exit /b 0
