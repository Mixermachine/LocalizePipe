@echo off
cd /d C:\git\LocalizePipe-2026-10-29
cd eval\scripts
call run_judge_steering_visible.bat --run=steering-__empty_probe --instrument=v3 --workers=1 --max-calls=1 > _probe_out.txt 2>&1
echo rc=%ERRORLEVEL% >> _probe_out.txt
