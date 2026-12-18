@echo off
rem Starts Ground Control. Close this window to stop it.
title Ground Control
cd /d "%~dp0"
if not exist "program\app\server.js" (
  echo Unzip the whole folder first: right-click the zip and choose Extract all.
  pause
  exit /b 1
)
echo Starting Ground Control. The first start takes about a minute.
"%~dp0node\node.exe" "%~dp0program\app\server.js" %*
if errorlevel 1 pause
