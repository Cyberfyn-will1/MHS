@echo off
REM ---------------------------------------------------------------------------
REM Start the local Redis server for MHS
REM Author : Newton Paul
REM Project: Mengo Hub School (MHS)
REM Created: 2026-12-05
REM
REM Redis listens on 127.0.0.1 only. Data is kept in data\redis so a restart
REM does not lose rate-limit or cache state.
REM ---------------------------------------------------------------------------
setlocal
cd /d "%~dp0.."

if not exist "tools\redis\redis-server.exe" (
    echo Redis is not installed in tools\redis.
    echo See docs\OPERATIONS.md for installation options.
    pause
    exit /b 1
)

if not exist "data\redis" mkdir "data\redis"

echo Starting Redis on 127.0.0.1:6379 ...
echo Press Ctrl+C to stop it.
echo.

tools\redis\redis-server.exe ^
    --port 6379 ^
    --bind 127.0.0.1 ^
    --dir "%CD%\data\redis" ^
    --appendonly yes

endlocal
