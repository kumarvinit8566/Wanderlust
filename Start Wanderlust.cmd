@echo off
cd /d "%~dp0"
echo Open http://127.0.0.1:3000 when Wanderlust is ready.
where node.exe >nul 2>&1
if not errorlevel 1 (
 node server.js
) else (
 "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" server.js
)
pause
