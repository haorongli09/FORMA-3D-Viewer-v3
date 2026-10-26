@echo off
setlocal
cd /d "%~dp0"
set "PORT=5278"
set "FORMA_BACKEND_PORT=8878"
node tools/launch.mjs
pause
endlocal
