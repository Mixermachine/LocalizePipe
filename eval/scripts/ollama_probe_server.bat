@echo off
REM Throwaway Ollama on 127.0.0.1:11435 for measuring knobs that the main install does not expose
REM per request: slot batching (OLLAMA_NUM_PARALLEL) and MoE expert placement (LLAMA_ARG_*_MOE).
REM Same models dir, same blobs - nothing is downloaded twice, and the :11434 install is untouched.
REM
REM ollama.exe spawns llama-server.exe as a child and only passes the flags it knows, so any
REM LLAMA_ARG_* variable left in this environment reaches the runner untouched.
REM
REM   eval\scripts\ollama_probe_server.bat parallel 4
REM   eval\scripts\ollama_probe_server.bat ncmoe 41            keep experts of first 41 blocks on CPU
REM   eval\scripts\ollama_probe_server.bat cmoe 1              keep every MoE weight on the CPU
REM   eval\scripts\ollama_probe_server.bat parallel 2 ctx 4096
REM
REM Close the window (or Ctrl+C) when done; the port is then free again.
setlocal enabledelayedexpansion
title Ollama :11435 (probe server)
cd /d "%~dp0..\.."

set OLLAMA_HOST=127.0.0.1:11435
set OLLAMA_MODELS=%USERPROFILE%\.ollama\models
set OLLAMA_VULKAN=1
set OLLAMA_IGPU_ENABLE=1
set OLLAMA_FLASH_ATTENTION=1
set OLLAMA_KV_CACHE_TYPE=q8_0
set OLLAMA_NUM_PARALLEL=1
set OLLAMA_MAX_LOADED_MODELS=1
set OLLAMA_CONTEXT_LENGTH=2048
set OLLAMA_KEEP_ALIVE=10m
set OLLAMA_DEBUG=1

:parse
if "%~1"=="" goto start
set K=%~1
set V=%~2
if /I "%K%"=="parallel" set OLLAMA_NUM_PARALLEL=%V%
if /I "%K%"=="ctx" set OLLAMA_CONTEXT_LENGTH=%V%
if /I "%K%"=="keepalive" set OLLAMA_KEEP_ALIVE=%V%
if /I "%K%"=="ncmoe" set LLAMA_ARG_N_CPU_MOE=%V%
if /I "%K%"=="cmoe" set LLAMA_ARG_CPU_MOE=%V%
shift
shift
goto parse

:start
echo [probe-server] host=%OLLAMA_HOST% parallel=%OLLAMA_NUM_PARALLEL% ctx=%OLLAMA_CONTEXT_LENGTH%
if defined LLAMA_ARG_N_CPU_MOE echo [probe-server] LLAMA_ARG_N_CPU_MOE=%LLAMA_ARG_N_CPU_MOE%
if defined LLAMA_ARG_CPU_MOE echo [probe-server] LLAMA_ARG_CPU_MOE=%LLAMA_ARG_CPU_MOE%
echo [probe-server] log=%CD%\eval\reports\probe_server.log
ollama serve > "eval\reports\probe_server.log" 2>&1
echo [probe-server] ollama serve exited with %ERRORLEVEL%
endlocal
