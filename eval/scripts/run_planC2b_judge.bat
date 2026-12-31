@echo off
title Plan C2b judging - 4 cells
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC2b-A0 --instrument=v3 --workers=2 --max-calls=8
echo === C2b A0 returned %ERRORLEVEL% ===
call eval\scripts\run_judge_steering_visible.bat --run=steering-planC2b-S1 --instrument=v3 --workers=2 --max-calls=8
echo === C2b S1 returned %ERRORLEVEL% ===
echo === done ===
