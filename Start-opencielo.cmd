@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 24 or newer from https://nodejs.org/ first.
  pause
  exit /b 1
)
node --env-file-if-exists=.env src/desktop.js --open
if errorlevel 1 pause
