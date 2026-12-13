@echo off
rem Plan E judging, index-translate:35b: A0, then C0, then C1. One cell per arm, so a pass needs one call.
rem A non-zero pass does not fall through to the next arm: a half-judged pair is worse than an unjudged one.
title Plan E judging - 35b (A0 then C0 then C1)
cd /d C:\git\LocalizePipe-2026-10-29

node eval\scripts\check_round_complete.js --round=planE-35b --arms-file=arms_planE.json --arms=A0,C0,C1 --family=index-translate-35b --tags=ff --expect=1
set RC=%ERRORLEVEL%
if not "%RC%"=="0" (echo === round planE-35b incomplete: %RC% === & exit /b %RC%)

echo === completeness ok, judging A0 ===
call eval\scripts\run_judge_steering_visible.bat --run=steering-planE-35b-A0 --instrument=v3 --workers=1 --max-calls=2
set RC=%ERRORLEVEL%
echo === A0 pass returned %RC% ===
if not "%RC%"=="0" (echo === A0 pass failed, stopping === & exit /b %RC%)

echo === judging C0 ===
call eval\scripts\run_judge_steering_visible.bat --run=steering-planE-35b-C0 --instrument=v3 --workers=1 --max-calls=2
set RC=%ERRORLEVEL%
echo === C0 pass returned %RC% ===
if not "%RC%"=="0" (echo === C0 pass failed, stopping === & exit /b %RC%)

echo === judging C1 ===
call eval\scripts\run_judge_steering_visible.bat --run=steering-planE-35b-C1 --instrument=v3 --workers=1 --max-calls=2
set RC=%ERRORLEVEL%
echo === C1 pass returned %RC% ===
if not "%RC%"=="0" (echo === C1 pass failed === & exit /b %RC%)

echo === all three arms judged; next: score_planE.js --round=planE-35b --family=index-translate-35b ===
exit /b 0
