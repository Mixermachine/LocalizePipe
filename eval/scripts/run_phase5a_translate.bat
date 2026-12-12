@echo off
REM phase5a: 8 reachable languages x {9b, 12b} x {A_LANG, A_MEAN}. Translations only; judging is a separate pass.
cd /d "%~dp0..\.."
title Phase5a translations (32 cells)

call eval\scripts\run_measure_steering_visible.bat --round=phase5a --arms-file=eval/steering/arms_phase5a_candidates.json --families=index-translate-9b,translategemma-12b --targets=nr,io,bh,dz,os,rn,bo,an
if errorlevel 1 goto :failed

echo.
echo phase5a translations complete.
exit /b 0

:failed
echo.
echo phase5a translation pass FAILED. Window stays open 30 seconds.
timeout /t 30 >nul
exit /b 1
