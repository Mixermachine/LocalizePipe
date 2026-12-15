@echo off
setlocal
title LocalizePipe settlement T3 - last single cell (xsr-Tibt)
cd /d "%~dp0..\.."
cls
if not exist "eval\runs\sweep-1-T3-V1\meta" mkdir "eval\runs\sweep-1-T3-V1\meta"
xcopy /E /I /Y "eval\runs\steering-sweep-1-T3\meta" "eval\runs\sweep-1-T3-V1\meta" >nul
node eval\scripts\judge_pool.js --run=sweep-1-T3-V1 --trans=eval/runs/steering-sweep-1-T3/S1 --out=eval/runs/steering-sweep-1-T3-V1/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=1 --max-calls=4
echo [T3-V1] exit %ERRORLEVEL%
echo T3 finished - next: node eval\scripts\audit_small_hybrid_coverage.js --write
exit /b 0
