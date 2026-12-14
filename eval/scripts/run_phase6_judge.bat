@echo off
setlocal enabledelayedexpansion
title LocalizePipe phase 6 - two draws of the same bytes
cd /d "%~dp0..\.."
cls
echo Phase 6 judging: 5 baseline cells judged TWICE (2 draws, 10 calls), same bytes both times.
for %%V in (1 2) do (
  echo.
  echo [draw %%V/2] preparing run phase6-P6base-v%%V
  if not exist "eval\runs\phase6-P6base-v%%V\meta" mkdir "eval\runs\phase6-P6base-v%%V"
  xcopy /E /I /Y "eval\runs\steering-phase6-P6base\meta" "eval\runs\phase6-P6base-v%%V\meta" >nul
  node eval\scripts\judge_pool.js --run=phase6-P6base-v%%V --trans=eval/runs/steering-phase6-P6base/translations --out=eval/runs/phase6-P6base-v%%V/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=1 --max-calls=5
  echo [draw %%V] exit !ERRORLEVEL!
)
echo.
echo phase 6 judging finished
exit /b 0
