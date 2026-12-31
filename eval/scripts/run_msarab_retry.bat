@echo off
setlocal
title LocalizePipe ms-Arab retry - num_predict 1024, one attempt
cd /d "%~dp0..\.."
cls
echo ms-Arab retry: same 29-word directive, num_predict 1024, temperature 0, top_p 1.
echo One attempt only. If it truncates again the cell is declared unmeasurable at the reference profile.
node eval\scripts\measure_steering_arms.js --round=phase6b --arms-file=eval/steering/arms_phase6.json --arms=P6dir --families=translategemma-12b --targets=ms-Arab --limit-rows=44 --num-predict=1024
echo exit %ERRORLEVEL%
echo.
node -e "const fs=require('fs');const p='eval/runs/steering-phase6b/translations/translategemma-12b/ms-Arab.json';if(!fs.existsSync(p)){console.log('no translation written');process.exit(0);}const j=JSON.parse(fs.readFileSync(p,'utf8'));const n=(j.rows||j.translations||[]).length;console.log('rows produced:',n,'of 44');"
exit /b 0
