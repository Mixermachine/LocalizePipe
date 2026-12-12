@echo off
REM Wave 8: Azerbaijani (az, az-Arab, az-Cyrl), Tajik (tg, tg-Arab), Tatar (tt, tt-Latn).
REM az/tg/tt baselines are carried from regen-2026-12-04; the script tags come from the msbase2 no-directive round.
cd /d "%~dp0..\.."
title Multiscript wave 8 (Azerbaijani + Tajik + Tatar)

node eval\scripts\seed_round_from_translations.js --round=ms8 --arm=A0 --from=regen-2026-12-04 --cells=az:index-translate-9b,az:translategemma-12b,tg:index-translate-9b,tg:translategemma-12b,tt:index-translate-9b,tt:translategemma-12b,de:index-translate-9b,de:translategemma-12b
node eval\scripts\seed_round_from_translations.js --round=ms8 --arm=A0 --from=steering-msbase2-A0 --cells=az-Arab:index-translate-9b,az-Arab:translategemma-12b,az-Cyrl:index-translate-9b,az-Cyrl:translategemma-12b,tg-Arab:index-translate-9b,tg-Arab:translategemma-12b,tt-Latn:index-translate-9b,tt-Latn:translategemma-12b
node eval\scripts\stage_steering_arm_runs.js --round=ms8 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms8 --arms=A0 --replicate-of=A0 --replicate-cells=15 --restage

call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-A0 --instrument=v3 --workers=2 --max-calls=15
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-A0r2 --instrument=v3 --workers=2 --max-calls=15

call eval\scripts\run_measure_steering_visible.bat --round=ms8 --arms-file=eval/steering/arms_ms8_cand.json --families=index-translate-9b,translategemma-12b --targets=az,az-Arab,az-Cyrl,tg,tg-Arab,tt,tt-Latn --generate-timeout-ms=150000

node eval\scripts\stage_steering_arm_runs.js --round=ms8 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-T1a --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-T1b --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms8-T1c --instrument=v3 --workers=2 --max-calls=14

echo.
echo wave 8 done.
ping -n 31 127.0.0.1 >nul
exit /b 0
