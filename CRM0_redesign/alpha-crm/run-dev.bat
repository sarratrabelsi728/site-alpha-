@echo off
rem Run the app from source on your own PC, with demo data (first run only).
rem Uses a separate data folder so it never touches real data.
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  python -m venv .venv
  call ".venv\Scripts\activate.bat"
  python -m pip install -r requirements.txt
) else (
  call ".venv\Scripts\activate.bat"
)
set ALPHA_CRM_DATA=%~dp0dev-data
python app.py --dev
