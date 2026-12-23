@echo off
rem Visible-console runner for the model reinstall E2E (AGENTS.md invariant 1).
rem Output is teed: live in this window, and kept in build\tmp\reinstall-e2e.log.
setlocal
title LP Model Reinstall E2E
cd /d C:\git\LocalizePipe-2026-10-29
set "GRADLE_OPTS=%GRADLE_OPTS% --enable-native-access=ALL-UNNAMED"

echo ============================================================
echo  Model reinstall E2E  -  %DATE% %TIME%
echo  Phase 1  detect 9B missing, expect 12B fallback
echo  Phase 2  pull index-translate:9b through the plugin path
echo  Phase 3  detect 9B present, expect routing back to it
echo  Phase 4  translate "Settings" to Hindi through the service
echo ============================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command "& { & cmd.exe /c '.\gradlew.bat test --tests de.aarondietz.localizepipe.translation.service.ModelReinstallLiveTest --no-build-cache --rerun-tasks --console=plain 2>&1' | Tee-Object -FilePath 'build\tmp\reinstall-e2e.log' }"

set "RC=%ERRORLEVEL%"
echo.
echo ============================================================
echo  finished - exit code %RC%
echo ============================================================
if not "%RC%"=="0" timeout /t 20 >nul
endlocal
