@echo off
setlocal
cd /d "%~dp0"
"%~dp0bun.exe" "%~dp0start-bun.cjs" --aot %*
exit /b %errorlevel%
