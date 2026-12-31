@echo off
setlocal
title LocalizePipe settlement re-judge - SAME BYTES
cd /d "%~dp0..\.."
set ROUND=%~1
if "%ROUND%"=="" set ROUND=settle-1
set MAXCALLS=%~2
if "%MAXCALLS%"=="" set MAXCALLS=6
cls
echo Settlement re-judge: %ROUND%, ceiling %MAXCALLS% calls.
echo These cells are re-judged from BYTE-IDENTICAL translations, so a difference is judge variance, not generation.
echo.
node eval\scripts\judge_pool.js --run=%ROUND%-V --trans=eval/runs/steering-%ROUND%\S1 --out=eval/runs/steering-%ROUND%-V\verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=1 --max-calls=%MAXCALLS%
set CODE=%ERRORLEVEL%
echo.
echo settlement judge exited %CODE%
exit /b %CODE%
