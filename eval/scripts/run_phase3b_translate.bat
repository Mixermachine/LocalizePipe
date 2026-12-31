@echo off
REM Round 1 translations for the is/cnr shipping plan. Three arms, 8 cells, sequential so only one model sits in VRAM.
cd /d "%~dp0..\.."
title Phase3b translations (A_FULL, A_BTN, A_ICU)

call eval\scripts\run_measure_steering_visible.bat --round=phase3b --arms-file=eval/steering/arms_phase3b_full_is_cnr.json --families=index-translate-9b,translategemma-12b --targets=is,cnr-Latn
if errorlevel 1 goto :failed

call eval\scripts\run_measure_steering_visible.bat --round=phase3b --arms-file=eval/steering/arms_phase3b_btn_is.json --families=index-translate-9b,translategemma-12b --targets=is
if errorlevel 1 goto :failed

call eval\scripts\run_measure_steering_visible.bat --round=phase3b --arms-file=eval/steering/arms_phase3b_icu_cnr.json --families=index-translate-9b,index-translate-35b --targets=cnr-Cyrl
if errorlevel 1 goto :failed

echo.
echo phase3b translations complete.
exit /b 0

:failed
echo.
echo phase3b translation pass FAILED. Window stays open 30 seconds.
timeout /t 30 >nul
exit /b 1
