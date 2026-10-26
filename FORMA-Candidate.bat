@echo off
setlocal
cd /d "%~dp0"
set "PORT=5279"
set "FORMA_BACKEND_PORT=8879"
node tools/launch.mjs
pause
endlocal
