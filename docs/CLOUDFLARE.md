# Free cloud deployment on Cloudflare Workers

Runs the web app, sync API and ElevenLabs forwarding on the Cloudflare free plan. No VM or local server is needed.

| Part | Service | Free limit |
| --- | --- | --- |
| Web app + API | Cloudflare Workers | 100,000 requests/day, 100 MB uploads |
| Synced meetings and tasks | D1 (`DB`, database `karya-db`) | 5 GB, 100,000 writes/day; 1.9 MB workspace |
| Login | Password + signed `HttpOnly` cookie (365 days), 10 attempts/min per IP (`LOGIN_LIMIT`) | — |
| Speech | ElevenLabs (your plan's credits) | — |
| Meeting analysis | Workers AI (`AI` binding) | 10,000 neurons/day |

Meetings are analysed by **Cloud AI** (Workers AI) by default; the in-browser Rules engine is the automatic fallback. Codex analysis needs a server-side Codex login and is not part of this deployment.

## Cloud AI (Workers AI)

`wrangler.toml` binds Workers AI as `AI`. The worker then exposes `POST /api/analyze` and adds `<meta name="karya-ai">` to `index.html`, which is how the browser knows Cloud AI exists. GitHub Pages, the local Node preview and the Sites deployment never set it, so they never call the endpoint.

- Model: `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (multilingual incl. Hindi, JSON schema mode). To try another catalog model, set `[vars] KARYA_AI_MODEL = "<id>"` (for example the cheaper `@cf/google/gemma-4-26b-a4b-it`) and redeploy. Check ids with `npx wrangler ai models list`.
- Request: `{text, date: "YYYY-MM-DD", context?: [strings]}` with the same login, same-origin and JSON rules as `/api/sync`. Text over 120,000 characters returns 413.
- Response: the Codex report shape, `{summary, decisions, tasks:[{title, owner, date, quote, steps}], questions, blockers}`, plus `partial: <n>` when n parts still failed after retries but at least one part succeeded. The browser validates every task with `public/accept.js` (the quote must be in the transcript, a recipient is not the owner, roster aliases apply, at most 6 steps, tasks without an owner go to review).
- Transcripts are split into ~7,500-character parts by line (at most 20 AI calls per meeting, 3 at a time), then merged and deduplicated by title + owner and by quote (not by the model's due date). The model sees numbered lines and returns line numbers, so quotes are always copied verbatim from the transcript. Transcript text is treated as untrusted input (`<` and `>` are sent as `‹ ›` so it cannot close the `<transcript>` delimiter) and is never logged.
- Retries: malformed output and non-quota model errors (e.g. JSON mode not met) share 2 retries per meeting.
- Errors: 503 `ai_unavailable` (no binding), 429 `limit` (daily neurons used up or capacity, even if other parts succeeded), 502 `model` or `format` (every part failed).

**Free quota.** The free plan includes 10,000 neurons per day (resets at 00:00 UTC). As a rough estimate a 30-minute Hinglish meeting uses about 1,000 neurons with the default model, so expect around 5–10 meetings a day; long meetings cost more. Check usage in the Cloudflare dashboard under AI → Workers AI.

**When the quota is used up** (or Workers AI is down), the meeting is never lost and speech is never sent to ElevenLabs again: the browser saves Rules notes and tasks, records the engine as `Rules` and shows the reason on the meeting with a **Retry** button. Retry, or More → Scan saved transcripts, re-analyses the saved text with Cloud AI once the quota resets; tasks you have not edited are upgraded in place instead of duplicated. On the Workers Paid plan usage beyond the free allocation is billed per neuron instead of failing.

Turn Cloud AI off per browser in Recording settings → **Cloud AI · On/Off**.

## Deploy

```sh
cd apps/web
npx wrangler login
npx wrangler d1 create karya-db                    # put the database_id in wrangler.toml
npx wrangler d1 migrations apply karya-db --remote # creates the workspace table (migrations/0001_init.sql)
npx wrangler secret put KARYA_PASSWORD             # login password
npx wrangler secret put KARYA_SESSION_SECRET       # long random string
npx wrangler secret put ELEVENLABS_API_KEY         # needs Speech-to-Text permission
npx wrangler deploy
```

The `[ai]` binding in `wrangler.toml` needs no secret; Workers AI is billed to the same account.

`wrangler deploy` runs `node scripts/embed.mjs` first, which bundles `public/` into `worker/index.js`.

## Sync storage (D1)

The workspace is one row per user in D1: `workspace(key TEXT PRIMARY KEY, etag TEXT NOT NULL, value TEXT NOT NULL)` (`migrations/0001_init.sql`). D1 is strongly consistent and each write is one atomic statement: a first write is `INSERT … ON CONFLICT(key) DO NOTHING`, later writes are `UPDATE … WHERE key=? AND etag=?`; when no row changes the API returns 409 and the browser re-reads and retries, so concurrent devices never overwrite each other silently. Reads return the stored JSON as is (no re-parse, for the 10 ms CPU limit).

A D1 row holds at most 2,000,000 bytes, so `/api/sync` accepts at most 1,900,000 bytes in D1 mode and returns 413 `{error:"Workspace too large"}` above that.

**Migration from KV.** Earlier deployments stored the workspace in Workers KV (`KARYA_KV`, key `karya/owner/workspace.json`). While `KARYA_KV` is still bound, the first read or write that finds no D1 row copies the KV value and its etag into D1 (`INSERT … ON CONFLICT DO NOTHING`), so existing devices keep their version and continue. KV is never written again. After every device has synced once, the `[[kv_namespaces]]` block can be removed.

Storage priority: `BUCKET` (Sites R2) → `DB` (D1) → `KARYA_KV` alone (legacy; not atomic, eventually consistent).

## Security notes

- When `KARYA_PASSWORD` is set, every page and API needs the session cookie (valid 365 days per device), and the Sites `oai-authenticated-user-id` header is ignored, so it cannot be spoofed. Only `manifest.webmanifest` and `icon*.svg|png` are served without login, because browsers may fetch them without cookies. The service worker and app shell stay behind login.
- Cloud AI sends meeting text (and, if Meeting context is on, up to five related earlier notes) to Workers AI on your Cloudflare account. Turn it off per browser if a meeting must stay on the device.
- Fail closed: if `KARYA_PASSWORD` is missing while `DB`, `KARYA_KV` or `AI` is bound (a Cloudflare deployment, not Sites), every request returns 503 `Server not configured` instead of trusting the Sites identity header. Set the secrets before deploying.
- Wrong passwords are delayed by 1.5 s, and `POST /login` is limited to 10 attempts per minute per IP (`[[ratelimits]] LOGIN_LIMIT`, keyed by `cf-connecting-ip`; 429 when exceeded). Use a long password. For email-based login, put Cloudflare Access (Zero Trust, free for up to 50 users) in front of the worker.
- Sessions are signed with `KARYA_SESSION_SECRET` and bound to the current password: changing `KARYA_PASSWORD` (or rotating `KARYA_SESSION_SECRET`) signs out every device.
- `/logout` only works from the app itself or a typed URL (`Sec-Fetch-Site: same-origin|none`, or a same-origin `Origin`), so other sites cannot sign you out. It sends `Clear-Site-Data: "cache"`; local meetings and tasks on the device are kept.
- Sync is opt-in per browser: Home → Browser sync → Enable sync. Recordings and private notes stay on the device.
