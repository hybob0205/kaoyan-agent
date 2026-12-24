@echo off
cd /d "%~dp0..\frontend"
call npm run dev -- --host 127.0.0.1 --port 5175 --strictPort
if errorlevel 1 pause
