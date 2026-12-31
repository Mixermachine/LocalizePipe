@echo off
REM Wave 11: Kyrgyz (ky, ky-Arab, ky-Latn), Mongolian (mn, mn-Mong), Uyghur (ug, ug-Cyrl).
REM Two measure calls, one family each (rule 18). The family switch now waits for /api/ps to empty before reloading.
cd /d "%~dp0..\.."
title Multiscript wave 11 (Kyrgyz + Mongolian + Uyghur)

node eval\scripts\seed_round_from_translations.js --round=ms11 --arm=A0 --from=regen-2026-12-04 --cells=ky:index-translate-9b,ky:translategemma-12b,mn:index-translate-9b,mn:translategemma-12b,ug:index-translate-9b,ug:translategemma-12b,de:index-translate-9b,de:translategemma-12b
node eval\scripts\seed_round_from_translations.js --round=ms11 --arm=A0 --from=steering-msbase2-A0 --cells=ky-Arab:index-translate-9b,ky-Arab:translategemma-12b,ky-Latn:index-translate-9b,ky-Latn:translategemma-12b,mn-Mong:index-translate-9b,mn-Mong:translategemma-12b,ug-Cyrl:index-translate-9b,ug-Cyrl:translategemma-12b
node eval\scripts\multiscript_preflight.js --round=ms11
if errorlevel 1 (

  echo preflight failed - not spending a call

  ping -n 21 127.0.0.1 >nul

  exit /b 1

)

node eval\scripts\stage_steering_arm_runs.js --round=ms11 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms11 --arms=A0 --replicate-of=A0 --replicate-cells=16 --restage

call eval\scripts\run_judge_steering_visible.bat --run=steering-ms11-A0 --instrument=v3 --workers=2 --max-calls=16
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms11-A0r2 --instrument=v3 --workers=2 --max-calls=16

call eval\scripts\run_measure_steering_visible.bat --round=ms11 --arms-file=eval/steering/arms_ms11_cand.json --families=index-translate-9b --targets=ky,ky-Arab,ky-Latn,mn,mn-Mong,ug,ug-Cyrl --generate-timeout-ms=240000
call eval\scripts\run_measure_steering_visible.bat --round=ms11 --arms-file=eval/steering/arms_ms11_cand.json --families=translategemma-12b --targets=ky,ky-Arab,ky-Latn,mn,mn-Mong,ug,ug-Cyrl --generate-timeout-ms=240000

node eval\scripts\stage_steering_arm_runs.js --round=ms11 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms11-T1a --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms11-T1b --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms11-T1c --instrument=v3 --workers=2 --max-calls=14

echo.
echo wave 11 done.
ping -n 31 127.0.0.1 >nul
exit /b 0
