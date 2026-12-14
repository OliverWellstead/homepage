#!/usr/bin/env bash
# Front page — macOS startup script.
#
# Starts a local server for THIS folder and opens it in Google Chrome. The
# front page is its own deployable, so it is served on its own port: the
# designer's start.sh takes 8080, and this one takes 8081, so the two can run
# side by side.
#
#   ./start.sh              # serves this folder at http://localhost:8081
#   PORT=9000 ./start.sh    # or pick your own port
#
# ES modules and relative paths both want a real http:// origin, so opening
# index.html from the Finder (file://) is not the same thing — use this.

set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-8081}"
URL="http://localhost:$PORT"

# Chrome is the intended browser, but do not fail on a machine that has not got
# it — fall back to whatever the system opens .html with.
open_browser() {
  open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL"
}

# If a server is already answering on that port, just open it.
if curl -sf -o /dev/null "$URL"; then
  echo "Server already running at $URL — opening the browser."
  open_browser
  exit 0
fi

echo "Starting the front page at $URL ..."
npx --yes serve . -l "$PORT" &
SERVER_PID=$!

# Stop the server when this script exits (Ctrl+C included).
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT INT TERM

# Wait for the server (up to ~20 s — covers the first-run npx download).
READY=0
for _ in $(seq 1 40); do
  if curl -sf -o /dev/null "$URL"; then
    READY=1
    break
  fi
  sleep 0.5
done

if [ "$READY" -eq 1 ]; then
  open_browser
  echo "Opened $URL."
  echo "Press Ctrl+C to stop the server."
else
  echo "Warning: server did not respond in time — open $URL manually." >&2
fi

wait "$SERVER_PID"
