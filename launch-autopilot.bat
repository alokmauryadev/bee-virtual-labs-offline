@echo off
title BEE Practical Auto-Simulator - Offline Runner
cd /d "%~dp0"

echo ======================================================================
echo       BEE Practical Auto-Simulator & Falstad Offline Server
echo ======================================================================
echo.

where node >nul 2>nul
if %errorlevel% equ 0 (
    echo [OK] Node.js detected. Opening Auto-Simulator Command Center on port 8777...
    start "" http://localhost:8777/autopilot.html
    node server.js
    goto end
)

echo [ERROR] Node.js not found. Please install Node.js or run server.js manually.
:end
pause
