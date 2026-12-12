@echo off
setlocal
cd /d "C:\git\LocalizePipe-2026-10-29"
set /a N=0
:loop
set /a N+=1
findstr /C:"canaries exited" eval\reports\pilot_live_*.log >nul 2>&1
if not errorlevel 1 ( echo canaries finished & exit /b 0 )
if %N% GEQ 150 ( echo timed out & exit /b 1 )
ping -n 11 127.0.0.1 >nul
goto loop
