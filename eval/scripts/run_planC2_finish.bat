@echo off
title Plan C2 judge - completeness gate, then A0 and S1
cd /d "%~dp0...."
node eval/scripts/check_round_complete.js --round=planC2 --arms=A0,S1 --expect=84 --union --rounds=planC,planC2,planC2b
set RC=%ERRORLEVEL%
if not "%RC%"=="0" (echo === round planC2 incomplete or coverage hole: %RC% === & exit /b %RC%)
call eval/scripts/run_judge_steering_visible.bat --run=steering-planC2-A0 --instrument=v3 --workers=2 --max-calls=140
set RC=%ERRORLEVEL%
if not "%RC%"=="0" (echo === A0 pass failed: %RC% === & exit /b %RC%)
call eval/scripts/run_judge_steering_visible.bat --run=steering-planC2-S1 --instrument=v3 --workers=2 --max-calls=140
set RC=%ERRORLEVEL%
if not "%RC%"=="0" (echo === S1 pass failed: %RC% === & exit /b %RC%)
echo === both sides judged; next: judge the 3 planC stragglers, then score ===
exit /b 0
