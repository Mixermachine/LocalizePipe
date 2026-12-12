@echo off
REM Visible console for a steering measurement round. AGENTS 1: long runs are never headless.
REM The window closes itself when the round ends; press 0 to keep it open and read the numbers.
setlocal
cd /d C:\git\LocalizePipe-2026-10-29
title LocalizePipe steering round %*
echo ================================================================
echo  LocalizePipe - steering measurement round
echo  args: %*
echo  started: %DATE% %TIME%
echo ================================================================
echo.
node eval\scripts\measure_steering_arms.js %*
set RC=%ERRORLEVEL%
echo.
echo ================================================================
echo  round finished, exit code %RC%
echo  translations: eval\runs\steering-*\
echo ================================================================
REM `choice` waits for a keypress when the window has no interactive stdin, which is how a wave bat sat idle for an
REM hour after measure had already finished: the next step (staging, judging) never ran and nothing was logged.
REM `timeout` needs no input, so the window still stays readable for 20 s and then closes itself.
echo closing in 20 s ...
timeout /t 20 /nobreak >nul
exit /b %RC%
