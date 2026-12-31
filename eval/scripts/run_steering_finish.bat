@echo off
REM Finish a steering round after the main pipeline: judge the candidate arm if it was not in the pipeline's
REM list, then decide over every non-baseline arm and write the report.
setlocal
if "%~1"=="" (echo usage: run_steering_finish.bat ^<round^> ^<arm^> [arm2] & exit /b 2)
set ROUND=%~1
set CAND=%~2
if not "%~3"=="" set CAND=%~2,%~3
cd /d C:\git\LocalizePipe-2026-10-29
title LocalizePipe steering finish %ROUND% %CAND%
echo ================================================================
echo  finishing round %ROUND% for arms %CAND%
echo  started %DATE% %TIME%
echo ================================================================

REM Arms are judged from an explicit list, one call each, so a missing arm is a visible failure rather than a
REM silently shorter run.
call :judge %CAND%
goto :after_judge

:judge
for %%C in (%~1) do (
  echo.
  echo === judging steering-%ROUND%-%%C ===
  node eval\scripts\judge_pool.js --run=steering-%ROUND%-%%C --instrument=v3 --workers=2 --max-calls=120
  echo judgment %%C exit %ERRORLEVEL%
)
goto :eof

:after_judge

echo.
echo === decision ===
node eval\scripts\decide_steering_arms.js --round=%ROUND% --arms-file=eval/steering/arms_%ROUND%.json --baseline=A0 --baseline-replicate=A0r2 --candidates=%CAND%
echo decide exit %ERRORLEVEL%

echo.
echo === report ===
node eval\scripts\report_steering_round.js --round=%ROUND%
echo report exit %ERRORLEVEL%

echo.
node eval\scripts\steering_status.js %ROUND%
echo finish done %DATE% %TIME%
choice /c 0q /t 30 /d q /n /m "press 0 to keep this window open, q to close it now [0/q] "
if errorlevel 2 exit /b 0
pause
