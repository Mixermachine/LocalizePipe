@echo off
setlocal
title LocalizePipe Kotlin test suite - language steering
cd /d C:\git\LocalizePipe-2026-10-29
set "GRADLE_OPTS=%GRADLE_OPTS% --enable-native-access=ALL-UNNAMED"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Continue'; & cmd.exe /c '.\gradlew.bat test --no-build-cache --rerun-tasks 2>&1' | Tee-Object -FilePath 'eval\reports\gradle_tests_language_steering_2026-12-23.log'; exit $LASTEXITCODE"
exit /b %ERRORLEVEL%
