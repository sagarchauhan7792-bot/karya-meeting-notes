@echo off
cd /d "%~dp0"
if "%~1"=="" (
echo Drag a meeting audio or video file onto Karya.cmd
pause
exit /b 1
)
if not exist .venv\Scripts\python.exe (
py -3 -m venv .venv || python -m venv .venv || goto failed
)
if not exist .venv\ready (
.venv\Scripts\python.exe -m pip install faster-whisper==1.2.1 av==16.0.1 || goto failed
echo ok>.venv\ready
)
.venv\Scripts\python.exe karya.py "%~1" || goto failed
pause
exit /b
:failed
echo Setup or transcription failed. Check Python 3.11 or 3.12, internet and the recording.
pause
