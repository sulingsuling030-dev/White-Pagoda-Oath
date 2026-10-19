@echo off
REM White Tower: type-check + rebuild single-file HTML (double click to run)
chcp 65001 >nul
cd /d "%~dp0"

set "NODE_EXE="
for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%i"
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%ProgramFiles(x86)%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles(x86)%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
for /d %%d in ("%USERPROFILE%\.workbuddy\binaries\node\versions\*") do if not defined NODE_EXE if exist "%%d\node.exe" set "NODE_EXE=%%d\node.exe"
if not defined NODE_EXE goto nonode

"%NODE_EXE%" scripts\build-with-log.mjs
if errorlevel 1 goto fail

echo.
echo [OK] Build finished. Launching game...
start "" "dist\index.html"
exit /b 0

:nonode
echo [ERROR] Node.js not found. Please install Node.js first,
echo         or set NODE_EXE at the top of this .bat file to your node.exe path.
pause
exit /b 1

:fail
echo.
echo [FAILED] Build stopped. Opening log file...
set "LOGFILE="
if exist "logs\latest.txt" for /f "usebackq delims=" %%p in ("logs\latest.txt") do set "LOGFILE=%%p"
if defined LOGFILE if exist "%LOGFILE%" start "" notepad "%LOGFILE%"
if not defined LOGFILE echo (no log file found)
echo Send this log file to the AI to get it fixed.
pause
exit /b 1
