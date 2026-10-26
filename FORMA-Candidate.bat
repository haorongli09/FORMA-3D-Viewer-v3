@echo off
setlocal
cd /d "%~dp0"
set "PORT=5277"
set "FORMA_BACKEND_PORT=8877"
node tools/launch.mjs
pause
endlocal
