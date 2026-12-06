@echo off
setlocal
cd /d "%~dp0brain-server" || exit /b 1
call run-server.bat
