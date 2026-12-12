@echo off
REM Remote worker — drives the GPU host's Ollama (192.168.178.41:11434) from this machine, so both
REM workers share one filesystem and therefore one claim directory. The process is local; the weights
REM are remote. Starts at the LIGHT end of the same ordered queue (small models first) while the local
REM worker grinds the heavy end, so the two meet in the middle.
REM
REM Launch: cmd /c start "LocalizePipe regen sweep (remote worker)" cmd.exe /c "eval\scripts\run_translate_all_remote.bat"
setlocal
title LocalizePipe regen sweep (remote worker)
cd /d "%~dp0..\.."
node "eval\scripts\translate_all_cells.js" --execute --confirm=dsv-cc32c1dc9b372bf4 --worker=remote --temperature=0 %*
set RC=%ERRORLEVEL%
echo.
echo remote sweep exited with %RC%
REM Pause only when a human launched it; a scheduled/background launch must close itself.
echo %* | findstr /C:"--no-pause" >nul 2>&1
if errorlevel 1 pause
exit /b %RC%
