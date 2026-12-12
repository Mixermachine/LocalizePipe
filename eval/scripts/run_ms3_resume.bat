@echo off
REM Resume wave 3 after the machine reboot: finish the interrupted candidate translation, top up the baseline
REM judgements, stage the shapes and judge them.
cd /d "%~dp0..\.."
title Multiscript wave 3 resume

echo === finish candidate translation (resumes partial cells)
call eval\scripts\run_measure_steering_visible.bat --round=ms3 --arms-file=eval/steering/arms_ms3_cand.json --families=index-translate-9b,translategemma-12b --targets=bm,bm-Latn,bm-Nkoo,sr,sr-Cyrl,sr-Latn --generate-timeout-ms=150000

echo === top up baseline judgements
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms3-A0 --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms3-A0r2 --instrument=v3 --workers=2 --max-calls=14

echo === stage and judge the three shapes
node eval\scripts\stage_steering_arm_runs.js --round=ms3 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms3-T1a --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms3-T1b --instrument=v3 --workers=2 --max-calls=14
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms3-T1c --instrument=v3 --workers=2 --max-calls=14

echo.
echo wave 3 resume complete.
timeout /t 30 >nul
exit /b 0
