@echo off
setlocal enabledelayedexpansion
title LocalizePipe settlement sweep - qualified strict-E bytes, ceiling 1011
cd /d "%~dp0..\.."
cls
node -e "const m=require('./eval/runs/steering-sweep-1/_sweep_manifest.json');const n1=m.cells.filter(c=>c.draws>=1).length,n2=m.cells.filter(c=>c.draws>=2).length;require('fs').writeFileSync('eval/runs/steering-sweep-1/_sweep_counts.txt', n1+' '+n2+' '+m.plannedCalls+' '+(n1+25)+' '+(n2+25))"
for /f "tokens=1,2,3,4,5" %%a in (eval\runs\steering-sweep-1\_sweep_counts.txt) do (set N1=%%a& set N2=%%b& set NPLAN=%%c& set CM1=%%d& set CM2=%%e)
echo Settlement sweep: qualified strict-E representative bytes re-judged on the SAME bytes.
echo   arm V1: !N1! draws (S1)   arm V2: !N2! draws (S2, two-draw cells)   planned !NPLAN! calls, ceiling 1011.
echo   judge_pool skips cells already judged on the same sha (the 3 earlier verdicts are kept, not re-bought).
echo.
if not exist "eval\runs\sweep-1-V1\meta" mkdir "eval\runs\sweep-1-V1\meta"
xcopy /E /I /Y "eval\runs\steering-sweep-1\meta" "eval\runs\sweep-1-V1\meta" >nul
node eval\scripts\judge_pool.js --run=sweep-1-V1 --trans=eval/runs/steering-sweep-1/S1 --out=eval/runs/steering-sweep-1-V1/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=2 --max-calls=!CM1!
set RC1=%ERRORLEVEL%
echo [V1] exit %RC1%
if "%RC1%"=="0" goto v1_ok
if "%RC1%"=="2" goto v1_cells_done
if "%RC1%"=="3" goto v1_cells_done
echo === V1 failed with %RC1%, stopping ===
exit /b %RC1%
:v1_cells_done
echo [V1] exit %RC1% = no cell left in the stack; some cells are blocked/attempts-exhausted ^(judge_attempts.json^) - continuing to V2
:v1_ok

if not exist "eval\runs\sweep-1-V2\meta" mkdir "eval\runs\sweep-1-V2\meta"
xcopy /E /I /Y "eval\runs\steering-sweep-1\meta" "eval\runs\sweep-1-V2\meta" >nul
node eval\scripts\judge_pool.js --run=sweep-1-V2 --trans=eval/runs/steering-sweep-1/S2 --out=eval/runs/steering-sweep-1-V2/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=2 --max-calls=!CM2!
set RC2=%ERRORLEVEL%
echo [V2] exit %RC2%
if "%RC2%"=="0" goto v2_ok
if "%RC2%"=="2" goto v2_cells_done
if "%RC2%"=="3" goto v2_cells_done
echo === V2 failed with %RC2%, V1 verdicts are on disk ===
exit /b %RC2%
:v2_cells_done
echo [V2] exit %RC2% = no cell left in the stack; some cells are blocked/attempts-exhausted ^(judge_attempts.json^)
:v2_ok

echo.
echo sweep judging finished - next: node eval\scripts\audit_small_hybrid_coverage.js --write
exit /b 0
