@echo off
REM Full-coverage round phase4a: the model-families the is/cnr night skipped.
REM is/35b has no baseline cell at all, so its A0 cell is generated here from corpus sources (the measure script's
REM new fallback). Everything else is either seeded from an existing translation or a new candidate cell.
cd /d "%~dp0..\.."
title Phase4a full coverage (is, cnr-Latn on 27b + 35b)

echo [1/3] Icelandic baseline on 35b (no baseline cell existed; sources come from the corpus)
call eval\scripts\run_measure_steering_visible.bat --round=phase4a --arms-file=eval/steering/arms_phase4a_a0_seed.json --families=index-translate-35b --targets=is
if errorlevel 1 goto :failed

echo [2/3] Icelandic candidate arms on 27b and 35b
call eval\scripts\run_measure_steering_visible.bat --round=phase4a --arms-file=eval/steering/arms_phase4a_is_all.json --families=translategemma-27b,index-translate-35b --targets=is
if errorlevel 1 goto :failed

echo [3/3] cnr-Latn is A0 only: seeded above, nothing to generate
echo phase4a translations complete.
exit /b 0

:failed
echo.
echo phase4a translation pass FAILED. Window stays open 30 seconds.
timeout /t 30 >nul
exit /b 1
