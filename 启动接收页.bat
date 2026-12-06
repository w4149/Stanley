@echo off
cd /d "%~dp0"
set "NODE="
if exist "%~dp0runtime\node.exe" set "NODE=%~dp0runtime\node.exe"
if not defined NODE (
  where node >nul 2>&1
  if %errorlevel%==0 set "NODE=node"
)
if not defined NODE if exist "%USERPROFILE%\.workbuddy\binaries\node\versions\current\node.exe" set "NODE=%USERPROFILE%\.workbuddy\binaries\node\versions\current\node.exe"
if not defined NODE (
  for /d %%D in ("%USERPROFILE%\.workbuddy\binaries\node\versions\*") do if exist "%%D\node.exe" set "NODE=%%D\node.exe"
)
if not defined NODE (
  echo Node.js not found. Install Node.js or restore runtime\node.exe.
  pause
  exit /b 1
)
if "%NODE%"=="node" (
  node launcher.mjs
) else (
  "%NODE%" launcher.mjs
)
pause
