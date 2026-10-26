@echo off
setlocal
cd /d "%~dp0"
set "PORT=5276"
set "FORMA_BACKEND_PORT=8876"
node tools/launch.mjs
pause
endlocal
