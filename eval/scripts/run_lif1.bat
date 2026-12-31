@echo off
REM Lifu: can the model deliver the language at all, in a script the judge can see?
REM A0 is a generic Limbu directive (7 words), C1 is the 42-word directive that produced real Limbu text in
REM Devanagari under the lif-Limb tag. The bare tag `lif` allows Deva and Limb, so Devanagari is compliant.
REM Cost when judged: 88 rows = 88 judge calls. Generation is local and free.
cd /d "%~dp0..\.."
title Lifu round lif1 - translate plus judge

node eval\scripts\measure_steering_arms.js --round=lif1 --arms-file=eval/steering/arms_lif1.json --families=translategemma-12b --targets=lif --generate-timeout-ms=240000
if errorlevel 1 goto failed

node eval\scripts\stage_steering_arm_runs.js --round=lif1 --arms=A0,C1
if errorlevel 1 goto failed

call eval\scripts\run_judge_steering_visible.bat --run=steering-lif1-A0 --instrument=v3 --workers=2 --max-calls=44
if errorlevel 1 goto failed
call eval\scripts\run_judge_steering_visible.bat --run=steering-lif1-C1 --instrument=v3 --workers=2 --max-calls=44
if errorlevel 1 goto failed

echo.
echo lif1 judged. Decide with:
echo   node eval\scripts\decide_steering_arms.js --round=lif1 --baseline=A0 --candidates=C1 --rule=ladder ...
ping -n 30 127.0.0.1 >nul
exit /b 0

:failed
echo.
echo lif1 FAILED - read the log above and eval\reports\steering_lif1.log
ping -n 60 127.0.0.1 >nul
exit /b 1
