@echo off
REM Wave 4: Punjabi (pa, pa-Arab) and Malay (ms, ms-Arab). These are the two cells that returned a wrong script while
REM the routing table rated them acceptable, so this is the tag comparison that matters most for the alphabet defect.
cd /d "%~dp0..\.."
title Multiscript wave 4 (Punjabi + Malay)

node eval\scripts\seed_round_from_translations.js --round=ms4 --arm=A0 --from=regen-2026-12-04 --cells=pa:index-translate-9b,pa:translategemma-12b,pa-Arab:index-translate-9b,pa-Arab:translategemma-12b,ms:index-translate-9b,ms:translategemma-12b,ms-Arab:index-translate-9b,ms-Arab:translategemma-12b,de:index-translate-9b,de:translategemma-12b
node eval\scripts\stage_steering_arm_runs.js --round=ms4 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms4 --arms=A0 --replicate-of=A0 --replicate-cells=10 --restage

call eval\scripts\run_judge_steering_visible.bat --run=steering-ms4-A0 --instrument=v3 --workers=2 --max-calls=10
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms4-A0r2 --instrument=v3 --workers=2 --max-calls=10

call eval\scripts\run_measure_steering_visible.bat --round=ms4 --arms-file=eval/steering/arms_ms4_cand.json --families=index-translate-9b,translategemma-12b --targets=pa,pa-Arab,ms,ms-Arab --generate-timeout-ms=150000

node eval\scripts\stage_steering_arm_runs.js --round=ms4 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms4-T1a --instrument=v3 --workers=2 --max-calls=10
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms4-T1b --instrument=v3 --workers=2 --max-calls=10
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms4-T1c --instrument=v3 --workers=2 --max-calls=10

echo.
echo wave 4 done.
ping -n 31 127.0.0.1 >nul
exit /b 0
