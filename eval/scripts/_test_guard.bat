@echo off
call eval\scriptsun_judge_steering_visible.bat --run=steering-ms15-A0 --instrument=v3 --workers=1 --max-calls=1 >nul 2>&1
echo WRAPPER_RC=%ERRORLEVEL%
