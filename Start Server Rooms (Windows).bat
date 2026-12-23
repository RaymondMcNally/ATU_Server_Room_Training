@echo off
cd /d "%~dp0"
echo Server Rooms - local server at http://localhost:8000/
echo Keep this window open while using the site. Close it to stop.
start "" http://localhost:8000/
rem Serves the site and a shared scenario leaderboard. Change LEADERBOARD_KEY to let you clear the board.
set LEADERBOARD_KEY=change-me
py tools\leaderboard_server.py --port 8000 2>nul || python tools\leaderboard_server.py --port 8000
