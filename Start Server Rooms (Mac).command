#!/bin/bash
# Double-click this to run the Server Rooms locally.
cd "$(dirname "$0")" || exit 1
PORT=8000
URL="http://localhost:$PORT/"
echo "======================================================"
echo "  Server Rooms — local server"
echo "======================================================"
echo "  Opening: $URL"
echo
echo "  KEEP THIS WINDOW OPEN while using the site."
echo "  To stop: close this window or press Ctrl+C."
echo "======================================================"
echo
( sleep 1; open "$URL" 2>/dev/null ) &
# Serves the site and a shared scenario leaderboard. Change LEADERBOARD_KEY to let you clear the board.
export LEADERBOARD_KEY="change-me"
if command -v python3 >/dev/null 2>&1; then exec python3 tools/leaderboard_server.py --port $PORT
else exec python tools/leaderboard_server.py --port $PORT; fi
