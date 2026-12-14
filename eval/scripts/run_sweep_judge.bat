@echo off
setlocal
title LocalizePipe settlement sweep - 673 calls, ceiling 1011
cd /d "%~dp0..\.."
cls
echo Settlement sweep: 525 cells re-judged on BYTE-IDENTICAL translations.
echo   arm V1: 525 draws (S1)   arm V2: 148 draws (S2, two-draw cells)
echo   planned 673 calls, authorised ceiling 1011.
echo.
if not exist "eval\runs\steering-sweep-1-V1\meta" mkdir "eval\runs\steering-sweep-1-V1\meta"
xcopy /E /I /Y "eval\runs\steering-sweep-1\meta" "eval\runs\steering-sweep-1-V1\meta" >nul
node eval\scripts\judge_pool.js --run=sweep-1-V1 --trans=eval/runs/steering-sweep-1/S1 --out=eval/runs/steering-sweep-1-V1/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=1 --max-calls=525
set RC1=%ERRORLEVEL%
echo [V1] exit %RC1%
if not "%RC1%"=="0" (
  echo === V1 failed with %RC1%, stopping ===
  exit /b %RC1%
)

if not exist "eval\runs\steering-sweep-1-V2\meta" mkdir "eval\runs\steering-sweep-1-V2\meta"
xcopy /E /I /Y "eval\runs\steering-sweep-1\meta" "eval\runs\steering-sweep-1-V2\meta" >nul
node eval\scripts\judge_pool.js --run=sweep-1-V2 --trans=eval/runs/steering-sweep-1/S2 --out=eval/runs/steering-sweep-1-V2/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=1 --max-calls=148
set RC2=%ERRORLEVEL%
echo [V2] exit %RC2%
if not "%RC2%"=="0" (
  echo === V2 failed with %RC2%, V1 verdicts are on disk ===
  exit /b %RC2%
)

echo.
echo sweep judging finished - next: node eval\scripts\audit_small_hybrid_coverage.js --write
exit /b 0
