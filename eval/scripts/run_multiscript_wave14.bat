@echo off
REM Wave 14: added script tags for ku, iu, tk, uz, zh. Baselines carried from msbase2.
cd /d "%~dp0..\.."
title Multiscript wave 14 (Kurdish + Inuktitut + Turkmen + Uzbek + Chinese)

node eval\scripts\seed_round_from_translations.js --round=ms14 --arm=A0 --from=steering-msbase2-A0 --cells=ku-Arab:index-translate-9b,ku-Arab:translategemma-12b,ku-Cyrl:index-translate-9b,ku-Cyrl:translategemma-12b,ku-Yezi:index-translate-9b,ku-Yezi:translategemma-12b,iu-Latn:index-translate-9b,iu-Latn:translategemma-12b,tk-Cyrl:index-translate-9b,tk-Cyrl:translategemma-12b,uz-Arab:index-translate-9b,uz-Arab:translategemma-12b,uz-Cyrl:index-translate-9b,uz-Cyrl:translategemma-12b,zh:index-translate-9b,zh:translategemma-12b
node eval\scripts\seed_round_from_translations.js --round=ms14 --arm=A0 --from=regen-2026-12-04 --cells=zh-Hant:index-translate-9b,zh-Hant:translategemma-12b,de:index-translate-9b,de:translategemma-12b
node eval\scripts\multiscript_preflight.js --round=ms14
if errorlevel 1 (

  echo preflight failed - not spending a call

  ping -n 21 127.0.0.1 >nul

  exit /b 1

)

node eval\scripts\stage_steering_arm_runs.js --round=ms14 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms14 --arms=A0 --replicate-of=A0 --replicate-cells=20 --restage

call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-A0 --instrument=v3 --workers=2 --max-calls=20
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-A0r2 --instrument=v3 --workers=2 --max-calls=20

call eval\scripts\run_measure_steering_visible.bat --round=ms14 --arms-file=eval/steering/arms_ms14_cand.json --families=index-translate-9b --targets=ku-Arab,ku-Cyrl,ku-Yezi,iu-Latn,tk-Cyrl,uz-Arab,uz-Cyrl,zh,zh-Hant --generate-timeout-ms=240000
call eval\scripts\run_measure_steering_visible.bat --round=ms14 --arms-file=eval/steering/arms_ms14_cand.json --families=translategemma-12b --targets=ku-Arab,ku-Cyrl,ku-Yezi,iu-Latn,tk-Cyrl,uz-Arab,uz-Cyrl,zh,zh-Hant --generate-timeout-ms=240000

node eval\scripts\stage_steering_arm_runs.js --round=ms14 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-T1a --instrument=v3 --workers=2 --max-calls=18
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-T1b --instrument=v3 --workers=2 --max-calls=18
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms14-T1c --instrument=v3 --workers=2 --max-calls=18

echo.
echo wave 14 done.
ping -n 31 127.0.0.1 >nul
exit /b 0
