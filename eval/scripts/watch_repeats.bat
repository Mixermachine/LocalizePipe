@echo off
setlocal
cd /d "C:\git\LocalizePipe-2026-10-29"
set /a N=0
:loop
set /a N+=1
if exist "eval\reports\regen-2026-12-01_pilot_repeats.json" ( echo repeats report written & exit /b 0 )
if %N% GEQ 90 ( echo timed out & exit /b 1 )
ping -n 11 127.0.0.1 >nul
goto loop
