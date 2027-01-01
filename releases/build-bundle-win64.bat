@ECHO OFF

REM Build WeKan Windows (win64) bundle - Meteor 3 style (no fibers needed).
REM
REM Prerequisites:
REM   1. Node.js 26.x from https://nodejs.org/
REM   2. 7-Zip from https://www.7-zip.org/
REM   3. wget  (choco install wget) or use curl
REM   4. Visual Studio Build Tools 2019 or later
REM      (or: npm install -g windows-build-tools)
REM
REM Usage: build-bundle-win64.bat 8.43

IF [%1] == [] GOTO usage

SET VERSION=%1

REM Everything is downloaded, unpacked and zipped in .tools\tmp, and node-gyp
REM goes to .tools\npm-global: no file is written outside the checkout's .tools\
REM (releases\tools-env.bat).
CALL "%~dp0tools-env.bat"
SET "WORK=%TEMP%\win64-bundle-%VERSION%"
IF NOT EXIST "%WORK%" MKDIR "%WORK%"
CD /D "%WORK%"

ECHO 1) Installing build tools
CALL npm install -g node-gyp @mapbox/node-pre-gyp

ECHO 2) Deleting old bundle directory
IF EXIST bundle (CALL DEL /F /S /Q bundle & RMDIR /S /Q bundle)
IF EXIST wekan-%VERSION%-win64.zip DEL wekan-%VERSION%-win64.zip

ECHO 3) Downloading amd64 bundle v%VERSION%
IF EXIST wekan-%VERSION%-amd64.zip DEL wekan-%VERSION%-amd64.zip
curl -L --insecure -o wekan-%VERSION%-amd64.zip ^
  https://github.com/wekan/wekan/releases/download/v%VERSION%/wekan-%VERSION%-amd64.zip

ECHO 4) Extracting bundle
CALL 7z x wekan-%VERSION%-amd64.zip
IF ERRORLEVEL 1 EXIT /B 1
IF EXIST wekan-%VERSION%-amd64\bundle MOVE wekan-%VERSION%-amd64\bundle bundle
IF NOT EXIST bundle\main.js EXIT /B 1
IF EXIST bundle\WeKanDesktop DEL bundle\WeKanDesktop
IF EXIST bundle\desktop-libs RMDIR /S /Q bundle\desktop-libs

ECHO 5) Rebuilding native Node.js modules for Windows
CD bundle\programs\server
CALL npm rebuild
CD ..\..\..

ECHO 6) Creating Windows bundle zip
python "%~dp0zip_layout.py" wekan-%VERSION%-win64.zip
IF ERRORLEVEL 1 EXIT /B 1

ECHO Done: %WORK%\wekan-%VERSION%-win64.zip
GOTO :eof

:usage
ECHO Usage: build-bundle-win64.bat VERSION
ECHO Example: build-bundle-win64.bat 8.43
:eof
