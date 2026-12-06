@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js 18 or newer first, then run this again.& pause & exit /b 1)
call npm.cmd ci --no-audit --no-fund
if errorlevel 1 goto fail
node deploy.cjs
if errorlevel 1 goto fail
pause
exit /b 0
:fail
echo Deployment stopped. No success is implied.
pause
exit /b 1
