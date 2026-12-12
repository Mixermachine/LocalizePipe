@echo off
setlocal
cd /d "C:\git\LocalizePipe-2026-10-29"
set REPORT=eval\reports\regen-2026-12-01_pilot.json
set /a N=0
:loop
set /a N+=1
if exist "%REPORT%" ( echo report appeared after %N% checks & exit /b 0 )
if %N% GEQ 200 ( echo timed out waiting for the report & exit /b 1 )
ping -n 16 127.0.0.1 >nul
goto loop
