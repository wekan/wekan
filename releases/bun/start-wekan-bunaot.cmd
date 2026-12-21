@echo off
setlocal
cd /d "%~dp0"
if not defined MONGO_URL (
  echo Set MONGO_URL to your MongoDB-compatible database.
  exit /b 1
)
if not defined ROOT_URL (
  echo Set ROOT_URL to the public URL of WeKan.
  exit /b 1
)
if not defined PORT set "PORT=3000"
if not exist "bunaot.exe" (
  echo Missing bunaot.exe.
  exit /b 1
)
bunaot.exe %*
