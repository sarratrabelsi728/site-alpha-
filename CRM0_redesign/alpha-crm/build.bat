@echo off
setlocal
cd /d "%~dp0"
echo.
echo ===== Alpha CRM : build =====
echo.

where python >nul 2>nul
if errorlevel 1 goto :nopython

if not exist ".venv\Scripts\python.exe" (
  echo [1/5] Creating virtual environment...
  python -m venv .venv
  if errorlevel 1 goto :fail
)
call ".venv\Scripts\activate.bat"
if errorlevel 1 goto :fail

echo [2/5] Installing dependencies (needs internet, only on this PC)...
python -m pip install --quiet --upgrade pip
python -m pip install --quiet -r requirements.txt pyinstaller
if errorlevel 1 goto :fail

echo [3/5] Running tests...
python -m unittest discover -s tests
if errorlevel 1 goto :fail

echo [4/5] Building the application...
if exist dist rmdir /s /q dist
if exist build rmdir /s /q build
pyinstaller --noconfirm --clean --onedir --noconsole --name AlphaCRM --add-data "static;static" app.py
if errorlevel 1 goto :fail

echo [5/5] Building the installer...
set "ISCC="
if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if exist "%ProgramFiles%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if exist "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"
if not defined ISCC goto :noinno
"%ISCC%" installer.iss
if errorlevel 1 goto :fail

echo.
echo ===== DONE =====
echo Give this single file to your customer:
echo     %~dp0installer_output\AlphaCRM-Setup.exe
echo.
pause
exit /b 0

:nopython
echo [ERROR] Python was not found. Install Python 3.11 or 3.12 (64-bit) from python.org
echo         and tick "Add python.exe to PATH" during setup. Then run this file again.
pause
exit /b 1

:noinno
echo.
echo [!] Inno Setup 6 was not found, so the installer was NOT built.
echo     The application itself is ready in:  %~dp0dist\AlphaCRM
echo     Install Inno Setup 6 (free) from jrsoftware.org, then run this file again.
pause
exit /b 1

:fail
echo.
echo [ERROR] The build failed. Read the messages above.
pause
exit /b 1
