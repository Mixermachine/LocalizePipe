@echo off
rem Visible-console runner for the gradle suite (AGENTS.md invariant 1).
rem Usage: run_gradle_visible.bat <log name> <gradle args...>
rem Output is teed: live in this window, and kept in build\tmp\<log name>.log
setlocal enabledelayedexpansion
set "LOGNAME=%~1"
shift

rem Rebuild the argument list from the raw %* tail so Windows batch parameter
rem delimiters (notably '=' in -Pkey=value) are not lost by %1 expansion.
set "ARGS="
for /f "tokens=1* delims= " %%A in ("%*") do set "ARGS=%%B"

:run
title LP gradle %LOGNAME%
cd /d C:\git\LocalizePipe-2026-10-29
set "GRADLE_OPTS=%GRADLE_OPTS% --enable-native-access=ALL-UNNAMED"
echo ============================================================
echo  gradlew %ARGS%
echo  log: build\tmp\%LOGNAME%.log
echo ============================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command "& { & cmd.exe /c '.\gradlew.bat %ARGS% 2>&1' | Tee-Object -FilePath 'build\tmp\%LOGNAME%.log' }"

set "RC=%ERRORLEVEL%"
echo.
echo ============================================================
echo  finished - exit code %RC%
echo ============================================================
if not "%RC%"=="0" timeout /t 20 >nul
endlocal
