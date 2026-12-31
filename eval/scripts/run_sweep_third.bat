@echo off
setlocal enabledelayedexpansion
title LocalizePipe settlement third draw - cells that disagreed after two draws
cd /d "%~dp0..\.."
cls
if not exist "eval\runs\steering-sweep-1-T\_sweep_manifest.json" (
  echo No third-draw stage at eval\runs\steering-sweep-1-T.
  echo Stage it first: node eval\scripts\sweep_settlement.js --round=sweep-1-T
  exit /b 2
)
node -e "const m=require('./eval/runs/steering-sweep-1-T/_sweep_manifest.json');require('fs').writeFileSync('eval/runs/steering-sweep-1-T/_sweep_counts.txt', m.cells.filter(c=>c.draws>=1).length+' '+m.plannedCalls)"
for /f "tokens=1,2" %%a in (eval\runs\steering-sweep-1-T\_sweep_counts.txt) do (set N1=%%a& set NPLAN=%%b)
echo Third draw for cells still disagreeing after two draws: !N1! cells, !NPLAN! calls.
echo A persistent 2-1 split is INDETERMINATE, never a capability verdict.
echo.
if not exist "eval\runs\sweep-1-T-V1\meta" mkdir "eval\runs\sweep-1-T-V1\meta"
xcopy /E /I /Y "eval\runs\steering-sweep-1-T\meta" "eval\runs\sweep-1-T-V1\meta" >nul
node eval\scripts\judge_pool.js --run=sweep-1-T-V1 --trans=eval/runs/steering-sweep-1-T/S1 --out=eval/runs/steering-sweep-1-T-V1/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=2 --max-calls=25
echo [T1] exit %ERRORLEVEL%

if not exist "eval\runs\sweep-1-T-V2\meta" mkdir "eval\runs\sweep-1-T-V2\meta"
xcopy /E /I /Y "eval\runs\steering-sweep-1-T\meta" "eval\runs\sweep-1-T-V2\meta" >nul
node eval\scripts\judge_pool.js --run=sweep-1-T-V2 --trans=eval/runs/steering-sweep-1-T/S2 --out=eval/runs/steering-sweep-1-T-V2/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=1 --max-calls=10
echo [T2] exit %ERRORLEVEL%
echo.
echo third draw finished - next: node eval\scripts\audit_small_hybrid_coverage.js --write
exit /b 0
