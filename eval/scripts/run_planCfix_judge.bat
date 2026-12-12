@echo off
title planCfix - re-judge 6 cells under the fixed validator
call eval\scripts\run_judge_steering_visible.bat --run=steering-planCfix-A0 --instrument=v3 --workers=2 --max-calls=12
set RC=%ERRORLEVEL%
echo === A0 returned %RC% ===
call eval\scripts\run_judge_steering_visible.bat --run=steering-planCfix-S1 --instrument=v3 --workers=2 --max-calls=12
set RC=%ERRORLEVEL%
echo === S1 returned %RC% ===
exit /b 0
