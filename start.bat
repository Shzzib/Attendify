@echo off
cd /d "%~dp0"
set PORT=8080
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do set LAN_IP=%%a
set LAN_IP=%LAN_IP: =%
echo Starting Attendify (HTTPS) on port %PORT% ...
set PORT=%PORT%
start "" /B node server\server.js
timeout /t 2 >nul
start "" "https://127.0.0.1:%PORT%/login.html"
echo This PC:  https://127.0.0.1:%PORT%/login.html
if defined LAN_IP echo Phone:  https://%LAN_IP%:%PORT%/login.html
echo Accept the certificate warning on first visit, then allow camera.
echo Sessions sync via /api/demo-sync — use npm start or node server/server.js
pause