@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if exist "app.env.cmd" call ".\app.env.cmd"
if not defined PORT set "PORT=8080"
if not defined LOG_LEVEL set "LOG_LEVEL=info"
if not defined MAX_EXPORTS set "MAX_EXPORTS=2"
if not defined DB_PATH if exist "..\data\polygon.db" set "DB_PATH=..\data\polygon.db"
if not defined DB_PATH set "DB_PATH=..\..\data\polygon.db"
if not exist "%DB_PATH%" (
  echo Database tidak ditemukan. Atur DB_PATH di app.env.cmd. 1>&2
  exit /b 1
)
echo Menjalankan Polygon Viewer di http://127.0.0.1:%PORT%/ (Ctrl-C untuk berhenti)
"%~dp0polygon-viewer.exe"
exit /b %errorlevel%