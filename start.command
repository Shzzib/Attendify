#!/bin/bash
cd "$(dirname "$0")" || exit 1
PORT="${PORT:-8080}"

if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT is already in use."
  echo "Stop the other server:  lsof -nP -iTCP:$PORT -sTCP:LISTEN"
  echo "Then:  kill <PID>"
  echo ""
  echo "Or run on another port:  PORT=8081 ./start.command"
  read -r -p "Press Enter to close..."
  exit 1
fi

if [ -n "${1:-}" ]; then
  PORT="$1"
fi

LAN_IP=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)

export PORT
echo "Starting Attendify (HTTPS) on port $PORT — sessions sync via /api/demo-sync"
echo ""
echo "  This Mac:     https://127.0.0.1:${PORT}/login.html"
if [ -n "$LAN_IP" ]; then
  echo "  Your phone:   https://${LAN_IP}:${PORT}/login.html"
else
  echo "  Your phone:   https://YOUR_MAC_IP:${PORT}/login.html  (System Settings → Network)"
fi
echo ""
echo "  First visit: accept the certificate warning, then allow camera."
echo "  Use ./start.command  (not bare start.command). Ctrl+C to stop."
echo ""

open "https://127.0.0.1:${PORT}/login.html" 2>/dev/null || true

exec node server/server.js