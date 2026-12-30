#!/usr/bin/env bash
# Force-regenerate local dev TLS cert (same port 8080 HTTPS).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
node -e "const { ensureDevCerts } = require('${ROOT}/server/lib/ensureDevCerts'); ensureDevCerts('${ROOT}', { force: true }); console.log('Restart: npm start');"