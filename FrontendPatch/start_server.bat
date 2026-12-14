@echo off
REM ============================================================
REM  start_server.bat
REM  Starts the Pixel Streaming signalling server on port 8080.
REM
REM  Command-line arguments override config.json, so packaging
REM  can never undo this. Use this instead of the start script
REM  inside the build.
REM
REM  Keep this file OUTSIDE the build folder.
REM ============================================================

set "SWS=D:\HDCaptureBPonly\Build\Windows\HDCaptureBPonly\Samples\PixelStreaming\WebServers\SignallingWebServer"
set "PORT=8080"

if not exist "%SWS%\dist\index.js" (
    echo.
    echo  Signalling server not found at:
    echo    %SWS%
    echo.
    echo  Package the project first, and run get_ps_servers.bat in
    echo  the WebServers folder if the SignallingWebServer is missing.
    echo.
    pause
    exit /b 1
)

cd /d "%SWS%"

echo.
echo  Starting signalling server on http://localhost:%PORT%
echo.

node ./dist/index.js --serve --player_port=%PORT% --http_root="%SWS%\www" --console_messages verbose

echo.
echo  Server stopped.
pause
