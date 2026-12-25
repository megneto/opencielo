@echo off
setlocal
cd /d "%~dp0"
node --env-file-if-exists=.env scripts/check-keys.js
pause
