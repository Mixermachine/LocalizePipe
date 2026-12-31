@echo off
REM LocalizePipe regen sweep launcher (AGENTS.md #1: visible, titled, self-closing console).
REM Double-click, or: cmd /c start "LocalizePipe regen sweep" cmd.exe /c "eval\scripts\run_translate_all.bat"
REM Any extra arguments are forwarded, e.g. --pilot  --families=index-translate-9b  --dry-run
setlocal
cd /d "%~dp0..\.."
node "eval\scripts\translate_all_cells.js" --execute --confirm=dsv-cc32c1dc9b372bf4 --temperature=0 %*
set RC=%ERRORLEVEL%
echo.
echo sweep exited with %RC%
REM Pause only when a human launched it; a scheduled/background launch must close itself.
if not "%~1"=="--no-pause" pause
exit /b %RC%
