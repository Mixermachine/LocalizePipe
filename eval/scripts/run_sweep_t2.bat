@echo off
setlocal enabledelayedexpansion
title LocalizePipe settlement T2 - remaining single, conflict and non-canonical cells
cd /d "%~dp0..\.."
cls
if not exist "eval\runs\steering-sweep-1-T2\_sweep_manifest.json" (
  echo No T2 stage. Stage it first: node eval\scripts\sweep_settlement.js --round=sweep-1-T2
  exit /b 2
)
if not exist "eval\runs\sweep-1-T2-V1\meta" mkdir "eval\runs\sweep-1-T2-V1\meta"
xcopy /E /I /Y "eval\runs\steering-sweep-1-T2\meta" "eval\runs\sweep-1-T2-V1\meta" >nul
node eval\scripts\judge_pool.js --run=sweep-1-T2-V1 --trans=eval/runs/steering-sweep-1-T2/S1 --out=eval/runs/steering-sweep-1-T2-V1/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=2 --max-calls=10
echo [T2-V1] exit %ERRORLEVEL%
if not exist "eval\runs\sweep-1-T2-V2\meta" mkdir "eval\runs\sweep-1-T2-V2\meta"
xcopy /E /I /Y "eval\runs\steering-sweep-1-T2\meta" "eval\runs\sweep-1-T2-V2\meta" >nul
node eval\scripts\judge_pool.js --run=sweep-1-T2-V2 --trans=eval/runs/steering-sweep-1-T2/S2 --out=eval/runs/steering-sweep-1-T2-V2/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=1 --max-calls=6
echo [T2-V2] exit %ERRORLEVEL%
echo.
echo T2 finished - next: node eval\scripts\audit_small_hybrid_coverage.js --write
exit /b 0
