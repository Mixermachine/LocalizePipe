@echo off
setlocal
title LocalizePipe v3 canaries - 8 calls
cd /d "%~dp0..\.."
cls
echo Canaries only: 8 provider calls, no cells, no repeats.
echo Log: eval\reports\pilot_run.log
echo.
node eval\scripts\run_pilot.js --live --yes --canaries-only %*
set CODE=%ERRORLEVEL%
echo.
echo canaries exited %CODE%
ping -n 21 127.0.0.1 >nul
exit /b %CODE%
