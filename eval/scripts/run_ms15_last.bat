@echo off
cd /d C:\git\LocalizePipe-2026-10-29
cd eval\scripts
title Wave 15 - last three cells
call run_judge_steering_visible.bat --run=steering-ms15-T1c --instrument=v3 --workers=1 --max-calls=3
call run_judge_steering_visible.bat --run=steering-ms15-A0 --instrument=v3 --workers=1 --max-calls=2
echo done
