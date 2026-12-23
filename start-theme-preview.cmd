@echo off
setlocal
set "DSH_HOME=%~dp0node_modules\.cache\spec011-local"
call "%~dp0start-web.cmd" -Port 0
