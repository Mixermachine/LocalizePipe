@echo off
REM Judge worker for the regen-2026-12-04 corpus. Paced, resumable, single writer.
REM
REM One invocation = one batch. A cell whose verdict is already valid is skipped, claimed cells are
REM skipped, and the manifest refuses to extend a tree made by a different judge/policy/prompt, so
REM restarting is always safe and never re-spends a message.
REM
REM Launch: cmd /c start "LocalizePipe judge batch" cmd.exe /c "eval\scripts\run_judge_regen.bat --max-calls=60 --no-pause"
setlocal
title LocalizePipe judge (regen-2026-12-04)
cd /d "%~dp0..\.."
node "eval\scripts\judge_cached_cells.js" ^
  --trans=eval/runs/regen-2026-12-04/translations ^
  --out=eval/runs/regen-2026-12-04/verdicts ^
  --judge=openai/gpt-6.2-sol ^
  --thinking=medium ^
  --max-judges=2 ^
  --max-tokens=420000 ^
  %*
set RC=%ERRORLEVEL%
echo.
echo judge batch exited with %RC%
REM Pause only when a human launched it; scheduled/background launches must close themselves.
echo %* | findstr /C:"--no-pause" >nul 2>&1
if errorlevel 1 pause
exit /b %RC%
