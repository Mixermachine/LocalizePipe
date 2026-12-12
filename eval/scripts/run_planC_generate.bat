@echo off
REM Plan C: generate BOTH sides under the current prompt (v5) and model (12b-opt).
REM Why not reuse eval/runs/regen-2026-12-01: those base cells are prompt v4 on the remote host with model
REM translategemma:12b. Judging them as a baseline for v5 steered cells would pool across prompt versions.
REM Generation is local and free: 74 cells x 44 rows.
cd /d "%~dp0..\.."
title LocalizePipe Plan C - generation (A0 + S1, 74 cells)

REM --targets is mandatory here: without it measure uses the curated cohort (8 targets), not Plan C's 37.
node eval\scripts\measure_steering_arms.js --round=planC --arms-file=eval/steering/arms_planC.json --families=translategemma-12b --targets=am,an,bh,bjn-Latn,bo,de,dv,dz,fr,ig,io,km,ky,li,mg,mn,mo,my,nd,nr,ny,oc,os,rm,rn,rw,sa,sd-Arab,se,sm,st,su,ti,tk,tt,xh,xsr-Tibt --generate-timeout-ms=240000
if errorlevel 1 goto failed
node eval\scripts\stage_steering_arm_runs.js --round=planC --arms=A0,S1
if errorlevel 1 goto failed

echo.
echo generation done. Judge next: 3,256 calls authorised (1,628 per side).
ping -n 30 127.0.0.1 >nul
exit /b 0

:failed
echo.
echo generation FAILED - see eval\reports\steering_planC.log
ping -n 60 127.0.0.1 >nul
exit /b 1
