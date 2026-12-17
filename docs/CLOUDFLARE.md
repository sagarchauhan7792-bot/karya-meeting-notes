# Free cloud deployment on Cloudflare Workers

Runs the web app, sync API and ElevenLabs forwarding on the Cloudflare free plan. No VM or local server is needed.

| Part | Service | Free limit |
| --- | --- | --- |
| Web app + API | Cloudflare Workers | 100,000 requests/day, 100 MB uploads |
| Synced meetings and tasks | Workers KV (`KARYA_KV`) | 1 GB, 1,000 writes/day |
| Login | Password + signed `HttpOnly` cookie (30 days) | — |
| Speech | ElevenLabs (your plan's credits) | — |
| Meeting analysis | Workers AI (`AI` binding) | 10,000 neurons/day |

Meetings are analysed by **Cloud AI** (Workers AI) by default; the in-browser Rules engine is the automatic fallback. Codex analysis needs a server-side Codex login and is not part of this deployment.

## Cloud AI (Workers AI)

`wrangler.toml` binds Workers AI as `AI`. The worker then exposes `POST /api/analyze` and adds `<meta name="karya-ai">` to `index.html`, which is how the browser knows Cloud AI exists. GitHub Pages, the local Node preview and the Sites deployment never set it, so they never call the endpoint.

- Model: `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (multilingual incl. Hindi, JSON schema mode). To try another catalog model, set `[vars] KARYA_AI_MODEL = "<id>"` (for example the cheaper `@cf/google/gemma-4-26b-a4b-it`) and redeploy. Check ids with `npx wrangler ai models list`.
- Request: `{text, date: "YYYY-MM-DD", context?: [strings]}` with the same login, same-origin and JSON rules as `/api/sync`. Text over 120,000 characters returns 413.
- Response: the Codex report shape, `{summary, decisions, tasks:[{title, owner, date, quote, steps}], questions, blockers}`. The browser validates every task with `public/accept.js` (the quote must be in the transcript, a recipient is not the owner, roster aliases apply, at most 6 steps, tasks without an owner go to review).
- Transcripts are split into ~7,500-character parts by line (at most 20 AI calls per meeting, 3 at a time), then merged and deduplicated. The model sees numbered lines and returns line numbers, so quotes are always copied verbatim from the transcript. Transcript text is treated as untrusted input and is never logged.
- Errors: 503 `ai_unavailable` (no binding), 429 `limit` (daily neurons used up or capacity), 502 `model` or `format`.

**Free quota.** The free plan includes 10,000 neurons per day (resets at 00:00 UTC). As a rough estimate a 30-minute Hinglish meeting uses about 1,000 neurons with the default model, so expect around 5–10 meetings a day; long meetings cost more. Check usage in the Cloudflare dashboard under AI → Workers AI.

**When the quota is used up** (or Workers AI is down), the meeting is never lost and speech is never sent to ElevenLabs again: the browser saves Rules notes and tasks, records the engine as `Rules` and shows the reason on the meeting with a **Retry** button. Retry, or More → Scan saved transcripts, re-analyses the saved text with Cloud AI once the quota resets; tasks you have not edited are upgraded in place instead of duplicated. On the Workers Paid plan usage beyond the free allocation is billed per neuron instead of failing.

Turn Cloud AI off per browser in Recording settings → **Cloud AI · On/Off**.

## Deploy

```sh
cd apps/web
npx wrangler login
npx wrangler kv namespace create karya-workspace   # put the id in wrangler.toml
npx wrangler secret put KARYA_PASSWORD             # login password
npx wrangler secret put KARYA_SESSION_SECRET       # long random string
npx wrangler secret put ELEVENLABS_API_KEY         # needs Speech-to-Text permission
npx wrangler deploy
```

The `[ai]` binding in `wrangler.toml` needs no secret; Workers AI is billed to the same account.

`wrangler deploy` runs `node scripts/embed.mjs` first, which bundles `public/` into `worker/index.js`.

## Security notes

- When `KARYA_PASSWORD` is set, every page and API needs the session cookie (valid 365 days per device), and the Sites `oai-authenticated-user-id` header is ignored, so it cannot be spoofed. Only `manifest.webmanifest` and `icon*.svg|png` are served without login, because browsers may fetch them without cookies. The service worker and app shell stay behind login.
- Cloud AI sends meeting text (and, if Meeting context is on, up to five related earlier notes) to Workers AI on your Cloudflare account. Turn it off per browser if a meeting must stay on the device.
- Always set the secrets before sharing the URL. Without `KARYA_PASSWORD`, the worker falls back to Sites mode.
- Wrong passwords are delayed by 1.5 s. Use a long password. For email-based login, put Cloudflare Access (Zero Trust, free for up to 50 users) in front of the worker.
- To sign out every device, rotate `KARYA_SESSION_SECRET`.
- Sync is opt-in per browser: Home → Browser sync → Enable sync. Recordings and private notes stay on the device.
