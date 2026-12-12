@echo off
setlocal
title LocalizePipe v3 pilot - live judge calls
cd /d "%~dp0..\.."
cls
echo Starting v3 pilot. This window stays busy: canaries, then cells, then repeats.
echo Log: eval\reports\pilot_run.log
echo.
node eval\scripts\run_pilot.js --live --yes %*
set CODE=%ERRORLEVEL%
echo.
echo pilot exited %CODE%
echo (window closes in 30s)
ping -n 31 127.0.0.1 >nul
exit /b %CODE%
