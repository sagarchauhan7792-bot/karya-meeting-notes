# Karya | meeting-notes

Single-owner project. Open this directory as the Orca workspace.

## Start on Windows

Use Node.js 24 LTS. Run Start-Karya.cmd (it opens the browser at the address the server prints, http://127.0.0.1:4173/ unless PORT is set in .env) or run npm start here. If the port is busy, close the other Karya window or set PORT. Stop with Ctrl+C. Try a synthetic transcript from Meetings → Paste transcript. The preview stores browser data separately from the live site. Test with fictional data first.

For the test suite run npm ci followed by npm test. To build the embedded web assets run npm run build:web. Android build instructions are in docs/ANDROID.md.

## Free cloud (Cloudflare)

To run everything in the cloud without a local server, deploy the worker to Cloudflare's free plan with password login, D1 sync, ElevenLabs speech and Cloud AI meeting analysis (NVIDIA-hosted models). See docs/CLOUDFLARE.md.

Install the site as an app (Chrome or Edge menu → Install / Add to Home screen). The installed app opens instantly, has a Record shortcut, and appears in the Android share sheet: share a WhatsApp voice note, audio file, chat export or text to **Karya** and it becomes a meeting (audio stays on the phone; transcription follows your Recording settings).

**Android app:** download [Karya.apk](https://github.com/sagarchauhan7792-bot/karya-meeting-notes/releases/download/android-latest/Karya.apk) (built and signed by GitHub Actions from `apps/twa`, see apps/twa/README.md). It opens the live site full screen, appears in the share sheet and shows the daily reminders. Allow installs from your browser or file manager when Android asks, open Karya and sign in once.

## Portable Codex mode

Close the basic server first. Use the root Start-with-Codex.cmd on Windows. Alternatively from a terminal use the following commands in order.

```sh
npm run codex:install
npm run codex:login
npm run start:codex
```

Choose Cloud settings → Enable cloud analysis to opt into server sync and Codex processing. With the local launchers the server is this computer. Keep it running. Codex uses your account limits and sends text to OpenAI. Switching back to basic mode requires pausing cloud analysis in the UI before stopping the server. Pending text waits for a worker. For server-only operation use docs/CLOUD.md.

Use the root launchers for this project. The separate launcher inside tools/codex-pc targets the original private website. Existing browser data is origin-specific. Use More → Transfer devices for a separate private backup. Never commit backups or .env files. The archive includes prebuilt dependencies for Android, not a bundled Node runtime or installed npm packages.

## Project map

| Directory | Purpose |
| --- | --- |
| apps/web/public | Recorder, transcript queue, tasks, dashboard, browser sync, fallback |
| apps/web/worker | Signed-in site API, ElevenLabs forwarding, workspace storage |
| apps/web/tests | Browser, worker, PC bridge and sync tests |
| apps/android | Android 1.8 source, resources, dependency manifest and build script |
| services | Private Node host, single-owner storage, Codex queue and cloud UI |
| tools/codex-pc | Original local Windows bridge and reusable Codex invoker |
| tools/cli | Optional legacy Python transcription utilities |
| tools/sendto | Windows Send To source |
| deploy | Private VM service and reverse proxy templates |
| tests | Cloud job tests |

## Choose a runtime

- The original private Karya site (its URL is omitted here) uses the Sites worker, signed-in identity and object storage. It defaults to browser processing when a local launcher is unreachable for a non-relayed meeting.
- Local preview uses loopback and a single local workspace. No login is provided locally, so any program on this computer can reach it. Keep it private. Browser analysis works without a model. ElevenLabs requires a server environment secret. Never paste keys into source or chat.
- Private cloud mode uses a dedicated Linux VM and a server-side Codex login. See docs/CLOUD.md before deployment. The VM, account login and billing have not been configured. The current APK points at the original site. For the independent cloud service use its mobile web URL.
- Google Drive reads use the original Sites connector. The standalone preview and VM cannot inherit that connector. Import a transcript instead.

Source is included. Android binary dependencies can be restored from the portable archive. Personal audio, account sessions, cloud records, Android signing keys, node_modules and service secrets are deliberately excluded. Android binary integrity is listed in apps/android/dependencies.json.

## GitHub source checkout

This checkout contains the app and server source, tests and deployment configuration. Restore the Android binary dependencies from the original owner's Karya-Portable.zip. Extract the archive and run:

```sh
node tools/restore-android-assets.mjs /path/to/extracted/meeting-notes
```

The script verifies every dependency against the original SHA-256 checksum. Run npm ci and npm test before deployment. The standalone web and Node services do not require the Android binaries.

Personal site URLs and the original Sites hosting configuration are excluded from this repository. The Android source keeps the placeholder https://karya.example.invalid; apps/android/build.sh substitutes KARYA_ORIGIN at build time and refuses to build with the placeholder (see docs/ANDROID.md). The legacy PC bridge must still be edited by hand. The test origin can remain a placeholder. Repackage the legacy bridge ZIP if changing its origin. Independent cloud Android authentication and pairing are pending. Do not embed gateway credentials or use a placeholder as an actual API endpoint.
