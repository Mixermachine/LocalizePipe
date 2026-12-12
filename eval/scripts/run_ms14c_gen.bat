@echo off
cd /d C:\git\LocalizePipe-2026-10-29
title ms14c confirmation - top up A0 and generate C1
call eval\scripts\run_measure_steering_visible.bat --round=ms14c --arms-file=eval/steering/arms_ms14c.json --families=translategemma-12b --targets=uz-Cyrl --generate-timeout-ms=240000
echo.
echo ms14c generation done.
