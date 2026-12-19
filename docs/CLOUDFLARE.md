# Free cloud deployment on Cloudflare Workers

Runs the web app, sync API and ElevenLabs forwarding on the Cloudflare free plan. No VM or local server is needed.

| Part | Service | Free limit |
| --- | --- | --- |
| Web app + API | Cloudflare Workers | 100,000 requests/day, 100 MB uploads |
| Synced meetings and tasks | D1 (`DB`, database `karya-db`) | 5 GB, 100,000 writes/day; 6 MB workspace |
| Login | Password once per device + signed `HttpOnly` cookie, renewed to 365 days on use (sliding), 10 attempts/min per IP (`LOGIN_LIMIT`) | — |
| Speech | ElevenLabs (your plan's credits) | — |
| Phone reminders | Web Push + cron trigger (`*/15 * * * *`) | 5 cron triggers per account |
| Meeting analysis | NVIDIA hosted models (`NVIDIA_API_KEY` secret, build.nvidia.com) | NVIDIA free API rate limits |

Meetings are analysed by **Cloud AI** (NVIDIA-hosted models) by default; the in-browser Rules engine is the automatic fallback. Codex analysis needs a server-side Codex login and is not part of this deployment. Cloudflare Workers AI is not used.

## Cloud AI (NVIDIA)

With the `NVIDIA_API_KEY` secret set, the worker exposes `POST /api/analyze` and adds `<meta name="karya-ai">` to `index.html`, which is how the browser knows Cloud AI exists. GitHub Pages, the local Node preview and the Sites deployment never set it, so they never call the endpoint.

- Models, tried in order for each transcript part: `qwen/qwen4-35b-a3b` (Qwen 4, best notes in our tests, ~40 s for a short meeting), then `nvidia/nemotron-3-ultra-550b-a55b`, then `minimaxai/minimax-m3.1-flash`. The next model is only used when the one before it is down, rate-limited or returns unreadable output. A model that fails twice in one meeting is skipped for the rest of that meeting; one NVIDIA reports retired (404/410) or that sends no response within 20 s (queued on NVIDIA's side) is skipped at once. The meeting details show which model wrote the notes (Task detection · Cloud AI · Qwen 4). Override the list with `[vars] KARYA_AI_MODELS = "a,b,c"`; check ids with `curl -H "Authorization: Bearer $NVIDIA_API_KEY" https://integrate.api.nvidia.com/v1/models`. NVIDIA retires models (for example `openai/gpt-oss-120b` in September 2026), so the fallback list keeps analysis working when one disappears.
- Request: `{text, date: "YYYY-MM-DD", context?: [strings]}` with the same login, same-origin and JSON rules as `/api/sync`. Text over 120,000 characters returns 413.
- Response: `{kind, overview, summary, topics:[{heading, points}], takeaways, suggestions, decisions, tasks:[{title, details, owner, date, quote, steps}], questions, blockers, models}` (`models` = which models answered; `combined: true` when several parts were combined), plus `partial: <n>` when n parts still failed but at least one part succeeded. The browser validates every task with `public/accept.js` (the quote must be in the transcript, a recipient is not the owner, roster aliases apply, at most 6 steps, tasks without an owner go to review).
- Notes before tasks: the model first states what kind of conversation it is (planning, review, teaching or talk, …) and writes an overview, then notes by topic, takeaways (advice and lessons worth remembering) and suggestions (ideas nobody committed to), and only then picks tasks. A talk or advice session with no work assigned gets full notes and no invented tasks.
- Transcripts are split into ~7,500-character parts by line (at most 20 parts per meeting, 3 at a time). Tasks are merged and deduplicated by title + owner and by quote (not by the model's due date). For several parts, one more model call receives every part's notes (not the transcript) and writes one overview and one set of topic notes for the whole meeting; if it fails, the parts' notes are joined in order. The model sees numbered lines and returns line numbers, so quotes are always copied verbatim from the transcript. Transcript text is treated as untrusted input (`<` and `>` are sent as `‹ ›` so it cannot close the `<transcript>` delimiter) and is never logged; NVIDIA error bodies are never logged either.
- Answers are streamed: a model must start answering within 20 s, and each call has a 120 s total timeout. Only the answer text is extracted from the stream (reasoning is skipped) to stay within the free plan's CPU limit. Unreadable output gets 2 retries per meeting on the same model before falling back. At most 45 model calls per meeting (Cloudflare free plan: 50 subrequests).
- Errors: 503 `ai_unavailable` (no key), 429 `limit` (every model rate-limited, even if other parts succeeded), 502 `key` (key invalid or expired: replace the secret), 502 `model` or `format` (every part failed).

**When Cloud AI fails** the meeting is never lost and speech is never sent to ElevenLabs again: the browser saves Rules notes and tasks, records the engine as `Rules` and shows the reason on the meeting with a **Retry** button. Retry, or More → Scan saved transcripts, re-analyses the saved text; tasks you have not edited are upgraded in place instead of duplicated. If the meeting was already analysed by Cloud AI, its notes are kept instead.

Turn Cloud AI off per browser in Recording settings → **Cloud AI · On/Off**.

## Phone reminders (Web Push)

More → Daily reminder → **Enable reminder** on an installed app (Android Chrome/Edge, desktop browsers, iOS 16.4+ home-screen app) asks for notification permission, subscribes the browser and sends the endpoint, chosen time and time-zone offset to `POST /api/push`. Every 15 minutes the cron trigger runs `scheduled()`: for each subscription whose time has passed it checks the user's reminder digest and, only if tasks are due today, overdue or waiting for review, sends an **empty** push signed with VAPID (ES256 JWT). The service worker then calls `POST /api/reminder` and shows one notification ("Karya · 2 due today · 1 overdue", up to three task titles); a tap opens the daily briefing. No payload means no message encryption.

- The digest (open dated tasks and the review count, at most 300 tasks) is written at every successful sync, so reminders need Browser sync; enabling a phone reminder turns it on.
- Subscriptions are accepted only for the browser push services (FCM, Mozilla, Apple, Windows). A 404/410 from the push service removes the subscription; other failures are retried on the next run. Turning the reminder off unsubscribes.
- Tables: `push` and `digest` (`migrations/0003_push.sql`). The page gets `<meta name="karya-push">` (VAPID public key) only when `DB` and `VAPID_PRIVATE_KEY` exist; otherwise the old in-tab reminder is used.
- Create the key once: `node -e "crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign']).then(k=>crypto.subtle.exportKey('jwk',k.privateKey)).then(j=>console.log(JSON.stringify(j)))" | npx wrangler secret put VAPID_PRIVATE_KEY`. Changing it invalidates every subscription (each phone must enable the reminder again).

## Deploy

```sh
cd apps/web
npx wrangler login
npx wrangler d1 create karya-db                    # put the database_id in wrangler.toml
npx wrangler d1 migrations apply karya-db --remote # creates the workspace tables (migrations/)
npx wrangler secret put KARYA_PASSWORD             # login password
npx wrangler secret put KARYA_SESSION_SECRET       # long random string
npx wrangler secret put ELEVENLABS_API_KEY         # needs Speech-to-Text permission
npx wrangler secret put NVIDIA_API_KEY             # Cloud AI meeting analysis (build.nvidia.com)
npx wrangler secret put VAPID_PRIVATE_KEY          # phone reminders: P-256 private key as JWK JSON (see below)
npx wrangler deploy
```

`wrangler deploy` runs `node scripts/embed.mjs` first, which bundles `public/` into `worker/index.js`.

## Sync storage (D1)

The workspace is one row per user in D1: `workspace(key TEXT PRIMARY KEY, etag TEXT NOT NULL, value TEXT NOT NULL)` (`migrations/0001_init.sql`). D1 is strongly consistent and each write is one atomic statement: a first write is `INSERT … ON CONFLICT(key) DO NOTHING`, later writes are `UPDATE … WHERE key=? AND etag=?`; when no row changes the API returns 409 and the browser re-reads and retries, so concurrent devices never overwrite each other silently. Reads return the stored JSON as is (no re-parse, for the 10 ms CPU limit).

A D1 row holds at most 2,000,000 bytes, so the workspace text is split into parts of at most 600,000 characters: part 0 stays in `workspace.value`, the rest go to `workspace_part(key, n, etag, value)` (`migrations/0002_parts.sql`), tagged with the etag of the write that made them. Each write is one D1 batch (a transaction): the etag check, deleting the old parts and inserting the new ones (only if the etag check won) succeed or fail together. Reads fetch the row and its parts in one batch.

`/api/sync` accepts at most 6,000,000 bytes in D1 mode (413 `{error:"Workspace too large"}` above that). To stay within the free plan's 10 ms CPU, the server parses the body once to validate it and then stores the records text exactly as sent instead of re-serializing it.

**On the device**, localStorage holds about 5.2 million characters per site. The browser keeps one short hash per record as its last synced state (earlier versions kept a second full copy, which halved the room). Browser sync shows how much device storage is used and warns at 80%.

**Migration from KV.** Earlier deployments stored the workspace in Workers KV (`KARYA_KV`, key `karya/owner/workspace.json`). While `KARYA_KV` is still bound, the first read or write that finds no D1 row copies the KV value and its etag into D1 (`INSERT … ON CONFLICT DO NOTHING`), so existing devices keep their version and continue. KV is never written again. The live deployment migrated on 2026-12-17 and no longer binds KV (the namespace is kept as a backup).

Storage priority: `BUCKET` (Sites R2) → `DB` (D1) → `KARYA_KV` alone (legacy; not atomic, eventually consistent).

## Security notes

- When `KARYA_PASSWORD` is set, every page and API needs the session cookie (365 days, renewed to a full year at most once a day whenever the device uses Karya, so a device in use is never asked again; changing `KARYA_PASSWORD` or signing out ends it), and the Sites `oai-authenticated-user-id` header is ignored, so it cannot be spoofed. Only `manifest.webmanifest` and `icon*.svg|png` are served without login, because browsers may fetch them without cookies. The service worker and app shell stay behind login.
- Cloud AI sends meeting text (and, if Meeting context is on, up to five related earlier notes) to NVIDIA's hosted API with your key. Turn it off per browser if a meeting must stay on the device.
- Fail closed: if `KARYA_PASSWORD` is missing while `DB` or `KARYA_KV` is bound or `NVIDIA_API_KEY` is set (a Cloudflare deployment, not Sites), every request returns 503 `Server not configured` instead of trusting the Sites identity header. Set the secrets before deploying.
- Wrong passwords are delayed by 1.5 s, and `POST /login` is limited to 10 attempts per minute per IP (`[[ratelimits]] LOGIN_LIMIT`, keyed by `cf-connecting-ip`; 429 when exceeded). Use a long password. For email-based login, put Cloudflare Access (Zero Trust, free for up to 50 users) in front of the worker.
- Sessions are signed with `KARYA_SESSION_SECRET` and bound to the current password: changing `KARYA_PASSWORD` (or rotating `KARYA_SESSION_SECRET`) signs out every device.
- `/logout` only works from the app itself or a typed URL (`Sec-Fetch-Site: same-origin|none`, or a same-origin `Origin`), so other sites cannot sign you out. It sends `Clear-Site-Data: "cache"`; local meetings and tasks on the device are kept.
- Sync is opt-in per browser: Home → Browser sync → Enable sync. Recordings and private notes stay on the device.
