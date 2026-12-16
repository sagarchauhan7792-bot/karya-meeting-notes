@echo off
setlocal EnableExtensions
cd /d "%~dp0" || goto failed
where node.exe >nul 2>&1 || goto missing
where npm.cmd >nul 2>&1 || goto missing
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22 || (a===22 && b>=15)?0:1)" || goto missing
set "CLI=tools\codex-pc\node_modules\@openai\codex\bin\codex.js"
if not exist "%CLI%" (
  echo Installing OpenAI Codex CLI in tools\codex-pc ...
  call npm.cmd run codex:install || goto failed
)
node "%CLI%" login status 2>&1 | findstr /I "ChatGPT" >nul
if errorlevel 1 (
  echo Sign in with ChatGPT in the browser.
  node "%CLI%" login || goto failed
)
node "%CLI%" login status 2>&1 | findstr /I "ChatGPT" >nul || goto failed
echo Select Cloud settings in Karya to send new transcripts to Codex on this PC.
set "KARYA_CODEX=1"
call Start-Karya.cmd
exit /b
:missing
echo Install Node.js 24 LTS with npm at https://nodejs.org/ and try again.
pause
exit /b 1
:failed
echo Setup stopped. Check the extracted files, internet and Codex sign-in.
pause
exit /b 1
