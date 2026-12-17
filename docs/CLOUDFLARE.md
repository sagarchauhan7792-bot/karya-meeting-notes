# Free cloud deployment on Cloudflare Workers

Runs the web app, sync API and ElevenLabs forwarding on the Cloudflare free plan. No VM or local server is needed.

| Part | Service | Free limit |
| --- | --- | --- |
| Web app + API | Cloudflare Workers | 100,000 requests/day, 100 MB uploads |
| Synced meetings and tasks | Workers KV (`KARYA_KV`) | 1 GB, 1,000 writes/day |
| Login | Password + signed `HttpOnly` cookie (30 days) | — |
| Speech | ElevenLabs (your plan's credits) | — |

Task extraction uses the in-browser Rules engine (and Browser AI where available). Codex analysis needs a server-side Codex login and is not part of this deployment.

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

`wrangler deploy` runs `node scripts/embed.mjs` first, which bundles `public/` into `worker/index.js`.

## Security notes

- When `KARYA_PASSWORD` is set, every page and API needs the session cookie, and the Sites `oai-authenticated-user-id` header is ignored, so it cannot be spoofed.
- Always set the secrets before sharing the URL. Without `KARYA_PASSWORD`, the worker falls back to Sites mode.
- Wrong passwords are delayed by 1.5 s. Use a long password. For email-based login, put Cloudflare Access (Zero Trust, free for up to 50 users) in front of the worker.
- To sign out every device, rotate `KARYA_SESSION_SECRET`.
- Sync is opt-in per browser: Home → Browser sync → Enable sync. Recordings and private notes stay on the device.
