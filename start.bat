@echo off
cd /d "%~dp0"
set PORT=8080
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do set LAN_IP=%%a
set LAN_IP=%LAN_IP: =%
echo Starting Attendify Node server on port %PORT% ...
set PORT=%PORT%
start "" /B node server.js
timeout /t 1 >nul
start "" "http://127.0.0.1:%PORT%/login.html"
echo This PC:  http://127.0.0.1:%PORT%/login.html
if defined LAN_IP echo Phone:  http://%LAN_IP%:%PORT%/login.html
echo Sessions sync via /api/demo-sync — use npm start or node server.js
pause