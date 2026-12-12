@echo off
title Plan C2 cleanup - 6 leftover cells across 4 runs
echo === cleanup: planC2 A0/cy, planC2 S1/sd-Deva, planC A0/dz+tt, planC S1/dz+xsr-Tibt ===
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC2-A0 --instrument=v3 --workers=2 --max-calls=8
echo === planC2-A0 returned %ERRORLEVEL% ===
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC2-S1 --instrument=v3 --workers=2 --max-calls=8
echo === planC2-S1 returned %ERRORLEVEL% ===
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-A0 --instrument=v3 --workers=2 --max-calls=8
echo === planC-A0 returned %ERRORLEVEL% ===
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC-S1 --instrument=v3 --workers=2 --max-calls=8
echo === planC-S1 returned %ERRORLEVEL% ===
echo === cleanup finished ===
