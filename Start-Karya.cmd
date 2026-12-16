@echo off
cd /d "%~dp0"
where node >nul 2>&1 || goto missing
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22 || (a===22 && b>=15)?0:1)" || goto missing
start "" /min powershell -NoProfile -Command "Start-Sleep 2; Start-Process http://127.0.0.1:4173"
node --env-file-if-exists=.env services/server.mjs
pause
exit /b
:missing
echo Install Node.js 24 LTS from https://nodejs.org/ then retry.
pause
