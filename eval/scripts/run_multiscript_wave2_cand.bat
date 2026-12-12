@echo off
REM Wave 2 candidate pass. Baselines and donors are already judged (8 each), so this only translates and judges the
REM three shapes. Uses the candidate-only arms file: an A0 entry in a measure arms file makes measure try to
REM re-translate the seeded baseline and abort on the freeze check.
cd /d "%~dp0..\.."
title Multiscript wave 2 candidates (Sindhi)

call eval\scripts\run_measure_steering_visible.bat --round=ms2 --arms-file=eval/steering/arms_ms2_cand.json --families=index-translate-9b,translategemma-12b --targets=sd,sd-Arab,sd-Deva,sd-Khoj,sd-Sind --generate-timeout-ms=150000

node eval\scripts\stage_steering_arm_runs.js --round=ms2 --arms=T1a,T1b,T1c
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms2-T1a --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms2-T1b --instrument=v3 --workers=2 --max-calls=12
call eval\scripts\run_judge_steering_visible.bat --run=steering-ms2-T1c --instrument=v3 --workers=2 --max-calls=12

echo.
echo wave 2 candidates judged.
ping -n 31 127.0.0.1 >nul
exit /b 0
