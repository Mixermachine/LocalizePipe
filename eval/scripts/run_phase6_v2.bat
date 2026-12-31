@echo off
title phase6 v2 remainder
cd /d "%~dp0..\.."
node eval\scripts\judge_pool.js --run=phase6-P6base-v2 --trans=eval/runs/steering-phase6-P6base/translations --out=eval/runs/phase6-P6base-v2/verdicts_v3 --judge=openai/gpt-6.2-sol --thinking=medium --instrument=v3 --workers=1 --max-calls=2
exit /b %ERRORLEVEL%
