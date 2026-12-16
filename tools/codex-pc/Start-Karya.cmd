@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || goto missing
where npm >nul 2>&1 || goto missing
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" || goto missing
if not exist "node_modules\@openai\codex\bin\codex.js" (
  echo Installing the official OpenAI Codex CLI in this folder...
  call npm install --no-audit --no-fund --no-save @openai/codex@0.178.0 || goto failed
)
node worker.mjs
if errorlevel 1 goto failed
exit /b
:missing
echo Please install Node.js LTS with npm from https://nodejs.org and reopen Start-Karya.cmd
pause
exit /b 1
:failed
echo Check your connection and ChatGPT sign-in. Keep all extracted files together.
pause
exit /b 1
