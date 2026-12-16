@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 goto python
py -3 "tools\play.py"
set "RESULT=%ERRORLEVEL%"
goto finish

:python
where python >nul 2>&1
if errorlevel 1 goto missing
python "tools\play.py"
set "RESULT=%ERRORLEVEL%"
goto finish

:missing
echo Python 3 is required. Install Python 3, then open this file again.
echo See START-RU.txt in the playable ZIP or README.md in the repository.
set "RESULT=1"

:finish
if not "%RESULT%"=="0" pause
exit /b %RESULT%
