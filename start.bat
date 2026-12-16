@echo off
cd /d "%~dp0"
echo Starting Josulasok TV Secure Server...
start "" http://localhost:5179
node server.js
pause

