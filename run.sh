#!/usr/bin/env bash
# Build the frontend (if needed) and start the party server on your LAN.
set -euo pipefail
cd "$(dirname "$0")"
unset VIRTUAL_ENV
if [[ ! -d frontend/node_modules ]]; then (cd frontend && npm install); fi
if [[ ! -f frontend/dist/index.html || -n "$(find frontend/src frontend/index.html -newer frontend/dist/index.html -print -quit)" ]]; then
  (cd frontend && npm run build)
fi
cd backend
exec uv run --extra tts python -m app.main
