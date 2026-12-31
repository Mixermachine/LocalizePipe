@echo off
setlocal
set /a N=0
:loop
set /a N+=1
tasklist /FI "PID eq 27316" 2>nul | findstr /C:"27316" >nul
if errorlevel 1 ( echo smoke process finished & exit /b 0 )
if %N% GEQ 240 ( echo timed out & exit /b 1 )
ping -n 11 127.0.0.1 >nul
goto loop
