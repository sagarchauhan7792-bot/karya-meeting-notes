Karya local transcription
Use Python 3.11 or 3.12. Extract the ZIP. The first run downloads dependencies and a multilingual Whisper model. Audio stays on your machine. Record with permission.

Windows
Drag an audio or video file onto Karya.cmd. A .karya.json file appears next to the recording. Use a writable folder.

Mac or Linux
In the extracted folder run
python3 -m venv .venv
source .venv/bin/activate
python -m pip install faster-whisper==1.2.1 av==16.0.1
python karya.py "meeting.m4a"

Advanced options on any system (activate the virtual environment first, on Windows use .venv\Scripts\activate)
python karya.py "meeting.m4a" --date 2026-12-15 --model small --language hi
Use the actual meeting date. Default is today. Omit --language for auto detection. Use --model tiny by default, base for a larger model, small for more detail. To use a cached model without a network connection add --offline.

Optional local AI summary and action drafts require Ollama installed and running locally
ollama pull qwen2.5:3b
python karya.py "meeting.m4a" --ai
Run --ai only with a trusted local model. If inference fails the transcript is retained for rule-based review. Review all suggested dates, tasks, speakers and decisions. Speaker identity is not inferred from voice.

Android
Download your saved audio in Karya and transfer it privately to the laptop. Return the .karya.json file to the phone. Open Meetings > Import and choose the JSON. Verify the meeting date and select Save & review tasks. Editing the transcript or date switches to local rules. To keep the original audio linked, open the original recorded meeting and attach the JSON there. Keep a backup outside the browser.
