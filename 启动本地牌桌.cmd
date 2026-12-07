@echo off
cd /d "%~dp0"
node scripts/play-local.mjs
if errorlevel 1 pause
