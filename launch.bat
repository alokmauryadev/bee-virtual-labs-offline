@echo off
title BEE Virtual Labs - Offline Runner
cd /d "%~dp0"

echo ======================================================================
echo             BEE Virtual Labs (IIT Kharagpur) - Offline Runner
echo ======================================================================
echo.
echo Checking runtime environment...

where node >nul 2>nul
if %errorlevel% equ 0 (
    echo [OK] Node.js detected. Starting local server on port 8777...
    start "" http://localhost:8777/
    node server.js
    goto end
)

where py >nul 2>nul
if %errorlevel% equ 0 (
    echo [OK] Python detected. Starting local server on port 8777...
    start "" http://localhost:8777/
    py -m http.server 8777
    goto end
)

where python >nul 2>nul
if %errorlevel% equ 0 (
    echo [OK] Python detected. Starting local server on port 8777...
    start "" http://localhost:8777/
    python -m http.server 8777
    goto end
)

echo [INFO] Neither Node nor Python found. Opening directly in default browser...
start "" "%~dp0index.html"

:end
pause
