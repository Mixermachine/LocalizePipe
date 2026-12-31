@echo off
REM Direct llama-server.exe on :18080, bypassing ollama serve, for placements Ollama cannot express:
REM slot batching, MoE expert offload, and host-visible weight placement.
REM Same blobs, same weights, same 32 GB pool; only the flags differ.
REM
REM   eval\scripts\llama_server_probe.bat np 4                        CPU-only, 4 slots
REM   eval\scripts\llama_server_probe.bat ngl 99 ncmoe 41             attention on iGPU, experts on CPU
REM   eval\scripts\llama_server_probe.bat ngl 41 profile hostexp      all layers GPU, expert weights in RAM
REM   eval\scripts\llama_server_probe.bat ngl 41 profile hostexp16    same, experts of blocks 0-15 only
REM
REM Close the window to stop the server.
setlocal enabledelayedexpansion
title llama-server :18080 (placement probe)
cd /d "%~dp0..\.."

set MODEL=%USERPROFILE%\.ollama\models\blobs\sha256-7d803928b68110b64880206f79ccd18e209d11091a21c689ca9e369687cb93f6
set BIN=%LOCALAPPDATA%\Programs\Ollama\lib\ollama\llama-server.exe
REM Ollama keeps its compute backends in a subfolder. Without this the runner prints
REM "warning: no usable GPU found" and silently runs CPU-only.
set GGML_BACKEND_PATH=%LOCALAPPDATA%\Programs\Ollama\lib\ollama\vulkan\ggml-vulkan.dll
set PATH=%LOCALAPPDATA%\Programs\Ollama\lib\ollama\vulkan;%LOCALAPPDATA%\Programs\Ollama\lib\ollama;%PATH%

set NP=1
set NGL=0
set NCMOE=
set CTX=4096
set THREADS=8
set UB=512
set LOADMODE=none
set PROFILE=none

:parse
if "%~1"=="" goto start
set K=%~1
set V=%~2
if /I "%K%"=="np" set NP=%V%
if /I "%K%"=="ngl" set NGL=%V%
if /I "%K%"=="ncmoe" set NCMOE=%V%
if /I "%K%"=="ctx" set CTX=%V%
if /I "%K%"=="threads" set THREADS=%V%
if /I "%K%"=="ub" set UB=%V%
if /I "%K%"=="loadmode" set LOADMODE=%V%
if /I "%K%"=="profile" set PROFILE=%V%
shift
shift
goto parse

:start
if not exist "%MODEL%" (
  echo [llama-probe] model blob not found: %MODEL%
  pause
  exit /b 1
)

set MOEARG=
if defined NCMOE set MOEARG=--n-cpu-moe %NCMOE%

REM profile decides where the 20.03 GB of expert tensors live. hostexp puts them in host-visible
REM Vulkan memory: still system RAM, but the GPU may compute on them, so the 16.3 GiB device-local
REM heap only has to hold attention + embedding (~1.7 GB).
set OTARG=
if /I "%PROFILE%"=="hostexp" set OTARG=-ot "blk\.[0-9]+\.ffn_(gate|up|down)_exps\.weight=Vulkan_Host"
if /I "%PROFILE%"=="hostexp16" set OTARG=-ot "blk\.([0-9]|1[0-5])\.ffn_(gate|up|down)_exps\.weight=Vulkan_Host"
if /I "%PROFILE%"=="hostall" set OTARG=-ot ".*_exps\.weight=Vulkan_Host"
if /I "%PROFILE%"=="embedcpu" set OTARG=-ot "token_embd.weight=CPU" -ot "output.weight=CPU"

echo [llama-probe] np=%NP% ngl=%NGL% %MOEARG% profile=%PROFILE% ctx=%CTX% threads=%THREADS% ub=%UB% loadmode=%LOADMODE%
if defined OTARG echo [llama-probe] ot=%OTARG%
echo [llama-probe] log=%CD%\eval\reports\llama_server_probe.log

"%BIN%" --model "%MODEL%" --host 127.0.0.1 --port 18080 --no-webui --jinja ^
  -c %CTX% -np %NP% -ngl %NGL% %MOEARG% %OTARG% -t %THREADS% -b 512 -ub %UB% ^
  --flash-attn on --cache-type-k q8_0 --cache-type-v q8_0 --load-mode %LOADMODE% -nkvo ^
  --log-verbosity 4 --no-log-prefix --no-log-timestamps > "eval\reports\llama_server_probe.log" 2>&1
echo [llama-probe] llama-server exited with %ERRORLEVEL%
endlocal
