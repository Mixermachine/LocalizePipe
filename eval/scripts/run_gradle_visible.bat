@echo off
rem Visible-console runner for the gradle suite (AGENTS.md invariant 1).
rem Usage: run_gradle_visible.bat <log name> <gradle args...>
rem Output is teed: live in this window, and kept in build\tmp\<log name>.log
setlocal enabledelayedexpansion
set "LOGNAME=%~1"
shift

rem %* still contains the log name after SHIFT, so rebuild the argument list.
set "ARGS="
:collect
if "%~1"=="" goto run
set "ARGS=!ARGS! %~1"
shift
goto collect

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
