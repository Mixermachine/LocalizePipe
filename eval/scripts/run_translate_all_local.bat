@echo off
REM Local worker on THIS machine (Radeon 780M iGPU) — the "local" worker in eval\workers.json.
REM There is no fixed family split: both workers walk ONE ordered queue from opposite ends and claim
REM cells as they go. This box starts at the heavy end (35B, 27B), the GPU host at the light end.
REM The remote worker is NOT started by this script; launch it separately when it is wanted, the
REM running worker does not need a restart for that.
REM
REM Launch: cmd /c start "LocalizePipe regen sweep (local)" cmd.exe /c "eval\scripts\run_translate_all_local.bat"
setlocal
title LocalizePipe regen sweep (local worker)
cd /d "%~dp0..\.."
set OLLAMA_HOST=127.0.0.1
set OLLAMA_PORT=11434
node "eval\scripts\translate_all_cells.js" --execute --confirm=dsv-cc32c1dc9b372bf4 --worker=local --temperature=0 %*
set RC=%ERRORLEVEL%
echo.
echo local sweep exited with %RC%
REM Pause only when a human launched it; a scheduled/background launch must close itself.
echo %* | findstr /C:"--no-pause" >nul 2>&1
if errorlevel 1 pause
exit /b %RC%
