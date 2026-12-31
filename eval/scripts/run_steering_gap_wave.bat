@echo off
REM Visible titled console for one steering judgement-gap wave. Launched via Start-Process cmd.exe /c.
REM The window closes automatically when the wave runner exits (AGENTS 1/1b).
setlocal
cd /d C:\git\LocalizePipe-2026-10-29
if "%~1"=="" (
  echo usage: run_steering_gap_wave.bat gapW1
  exit /b 2
)
title LocalizePipe steering gap %~1
echo ================================================================
echo  LocalizePipe steering judgement-gap wave %~1
echo  started: %DATE% %TIME%
echo ================================================================
node eval\scripts\run_steering_gap_wave.js --round=%~1 %~2 %~3
set RC=%ERRORLEVEL%
echo.
echo ================================================================
echo  wave %~1 finished, exit code %RC%
echo ================================================================
exit /b %RC%
