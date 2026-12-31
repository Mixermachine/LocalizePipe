@echo off
cd /d C:\git\LocalizePipe-2026-10-29
title Wave 15 (Limbu) - the last two tags
node eval\scripts\seed_round_from_translations.js --round=ms15 --arm=A0 --from=steering-msbase2-A0 --cells=lif-Deva:index-translate-9b,lif-Deva:translategemma-12b,lif-Limb:index-translate-9b,lif-Limb:translategemma-12b
node eval\scripts\seed_round_from_translations.js --round=ms15 --arm=A0 --from=regen-2026-12-04 --cells=de:index-translate-9b,de:translategemma-12b
node eval\scripts\multiscript_preflight.js --round=ms15 --expect-a0=6
if errorlevel 1 (
  echo preflight failed - not spending a call
  exit /b 1
)
node eval\scripts\stage_steering_arm_runs.js --round=ms15 --arms=A0
node eval\scripts\stage_steering_arm_runs.js --round=ms15 --arms=A0 --replicate-of=A0 --replicate-cells=6 --restage
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms15-A0 --instrument=v3 --workers=2 --max-calls=6
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms15-A0r2 --instrument=v3 --workers=2 --max-calls=6
call eval\scripts\run_measure_steering_visible.bat --round=ms15 --arms-file=eval/steering/arms_ms15_cand.json --families=index-translate-9b --targets=lif-Deva,lif-Limb --generate-timeout-ms=200000
call eval\scripts\run_measure_steering_visible.bat --round=ms15 --arms-file=eval/steering/arms_ms15_cand.json --families=translategemma-12b --targets=lif-Deva,lif-Limb --generate-timeout-ms=200000
node eval\scripts\stage_steering_arm_runs.js --round=ms15 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms15-T1a --instrument=v3 --workers=2 --max-calls=4
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms15-T1b --instrument=v3 --workers=2 --max-calls=4
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms15-T1c --instrument=v3 --workers=2 --max-calls=4
echo.
echo wave 15 done.
