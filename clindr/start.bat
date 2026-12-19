@echo off
cd /d "%~dp0"
where node >nul 2>nul
if %errorlevel%==0 (
  start "" "http://127.0.0.1:4173"
  node server.mjs
  exit /b
)
where python >nul 2>nul
if %errorlevel%==0 (
  start "" "http://127.0.0.1:4173"
  python -m http.server 4173 --bind 127.0.0.1
  exit /b
)
start "" "%~dp0index.html"
