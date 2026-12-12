@echo off
REM Full post-measurement pipeline for a steering round. Visible console by design (AGENTS 1).
REM Order matters: stage (write-once) -> sampled replicate -> judge each tree in sequence (the judge lock is
REM global, so parallel passes refuse each other) -> decide -> report.
setlocal
if "%~1"=="" (echo usage: run_steering_pipeline.bat ^<round^> [candidate-arm] & exit /b 2)
set ROUND=%~1
set CAND=%~2
if "%CAND%"=="" set CAND=A1
set ARMSFILE=eval\steeringrms_%ROUND%.json
cd /d C:\git\LocalizePipe-2026-10-29
title LocalizePipe steering pipeline %ROUND%
echo ================================================================
echo  steering pipeline - round %ROUND%
echo  started %DATE% %TIME%
echo ================================================================

echo.
echo === [1/7] staging arms ===
node eval\scripts\stage_steering_arm_runs.js --round=%ROUND% --arms=A0,A1,%CAND% --restage
echo stage arms exit %ERRORLEVEL%

echo.
echo === [2/7] staging replicate sample ===
node eval\scripts\stage_steering_arm_runs.js --round=%ROUND% --replicate-of=A0 --restage
echo stage replicate exit %ERRORLEVEL%

for %%A in (steering-%ROUND%-A0 steering-%ROUND%-A1 steering-%ROUND%-A0r2 steering-%ROUND%-%CAND%) do (
  echo.
  echo === judging %%A ===
  node eval\scripts\judge_pool.js --run=%%A --instrument=v3 --workers=2 --max-calls=80
  echo judgment %%A exit %ERRORLEVEL%
)

echo.
echo === [6/7] decision ===
node eval\scripts\decide_steering_arms.js --round=%ROUND% --arms-file=%ARMSFILE% --baseline=A0 --baseline-replicate=A0r2 --candidates=%CAND%
echo decide exit %ERRORLEVEL%

echo.
echo === [7/7] report ===
node eval\scripts\report_steering_round.js --round=%ROUND%
echo report exit %ERRORLEVEL%

echo.
node eval\scripts\steering_status.js %ROUND%
echo pipeline finished %DATE% %TIME%
choice /c 0q /t 30 /d q /n /m "press 0 to keep this window open, q to close it now [0/q] "
if errorlevel 2 exit /b 0
pause
