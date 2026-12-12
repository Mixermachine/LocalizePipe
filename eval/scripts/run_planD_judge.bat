@echo off
title Plan D judging - index-translate:9b-opt, A0 then S1
node eval/scripts/check_round_complete.js --round=planD --arms=A0,S1 --family=index-translate-9b --expect=123
set RC=%ERRORLEVEL%
if not "%RC%"=="0" (echo === round planD incomplete: %RC% === & exit /b %RC%)
echo === completeness ok, judging A0 ===
call eval\scripts\run_judge_steering_visible.bat --run=steering-planD-A0 --instrument=v3 --workers=2 --max-calls=180
set RC=%ERRORLEVEL%
echo === A0 pass returned %RC% ===
if not "%RC%"=="0" (echo === A0 pass failed, stopping === & exit /b %RC%)
call eval\scripts\run_judge_steering_visible.bat --run=steering-planD-S1 --instrument=v3 --workers=2 --max-calls=180
set RC=%ERRORLEVEL%
echo === S1 pass returned %RC% ===
if not "%RC%"=="0" (echo === S1 pass failed === & exit /b %RC%)
echo === both sides judged; next: score --round=planD --family=index-translate-9b ===
exit /b 0
