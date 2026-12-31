@echo off
cd /d C:\git\LocalizePipe-2026-10-29
cd eval\scripts
title Wave 14 T1c - finish the 15 blocked cells
call run_judge_steering_visible.bat --run=steering-ms14-T1c --instrument=v3 --workers=2 --max-calls=16
echo.
echo T1c finish done.
