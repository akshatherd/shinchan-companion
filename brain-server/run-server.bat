@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "VENV_DIR=.venv-win"
set "BASE_PYTHON="
for %%P in ("%USERPROFILE%\AppData\Local\Programs\Python\Python314\python.exe" "%USERPROFILE%\AppData\Local\Programs\Python\Python313\python.exe" "%USERPROFILE%\AppData\Local\Programs\Python\Python312\python.exe" "%USERPROFILE%\AppData\Local\Programs\Python\Python311\python.exe" "%USERPROFILE%\AppData\Local\Programs\Python\Python310\python.exe") do (
  if not defined BASE_PYTHON if exist "%%~P" set "BASE_PYTHON=%%~P"
)
set "REBUILD_VENV="
if not exist "%VENV_DIR%\Scripts\python.exe" set "REBUILD_VENV=1"
if exist "%VENV_DIR%\Scripts\python.exe" (
  "%VENV_DIR%\Scripts\python.exe" -c "import sys" >nul 2>&1
  if errorlevel 1 set "REBUILD_VENV=1"
)
if defined REBUILD_VENV (
  echo Creating a working Python virtual environment...
  if defined BASE_PYTHON (
    "%BASE_PYTHON%" -m venv "%VENV_DIR%"
  ) else (
    py -3 -m venv "%VENV_DIR%"
    if errorlevel 1 python -m venv "%VENV_DIR%"
  )
  if errorlevel 1 (
    echo Python could not create .venv. Install Python 3.10 or newer and run this script again.
    exit /b 1
  )
)
"%VENV_DIR%\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 exit /b 1
if not exist ".env" copy /Y ".env.example" ".env" >nul
if not defined MUSE_HOST set "MUSE_HOST=0.0.0.0"
if not defined MUSE_PORT set "MUSE_PORT=8000"
echo Brain server is starting on http://%MUSE_HOST%:%MUSE_PORT%
"%VENV_DIR%\Scripts\python.exe" -m uvicorn main:app --host "%MUSE_HOST%" --port "%MUSE_PORT%"
