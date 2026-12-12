@echo off
cd /d C:\git\LocalizePipe-2026-10-29
cd eval\scripts
title Recovery probe - one paid call on ms14 T1c
call run_judge_steering_visible.bat --run=steering-ms14-T1c --instrument=v3 --workers=1 --max-calls=1
echo probe rc=%ERRORLEVEL%
