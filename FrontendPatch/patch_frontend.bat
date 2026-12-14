@echo off
REM ============================================================
REM  patch_frontend.bat
REM  Re-installs the capture receiver into the packaged build's
REM  Pixel Streaming frontend. Run this after every package.
REM
REM  Put this file, patch_frontend.ps1 and file-receiver.js
REM  together in one folder (e.g. D:\SSDownTest\FrontendPatch\)
REM  then just double-click this.
REM ============================================================
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0patch_frontend.ps1"
echo.
pause
