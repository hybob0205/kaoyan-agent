@echo off
cd /d "%~dp0..\backend"
set "PYTHON_CMD=python"
if exist ".venv\Scripts\python.exe" set "PYTHON_CMD=.venv\Scripts\python.exe"
"%PYTHON_CMD%" -m alembic upgrade head
if errorlevel 1 (
  pause
  exit /b 1
)
"%PYTHON_CMD%" -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8003
if errorlevel 1 pause
