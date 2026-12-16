# Private Google Cloud deployment

This is a deployment template and tested local queue. It has not been deployed to a Google account. Use one dedicated Linux VM with a persistent disk, one service instance and a private HTTPS hostname. Keep the VM running independently of the laptop. This setup is for one trusted owner. Personal Codex credentials must never serve paying users.

## Before spending

In Google Cloud Console review existing Compute Engine instances, Billing → Credits, quotas, region and current free usage. Check disk, CPU/RAM, external IPv4, egress and tax separately. A free allowance does not guarantee zero charges. Do not start paid resources under the current free-only preference. Check organization permission to send meeting data through speech and model providers.

## Host installation

Use an existing approved VM. Install Node 24 at /usr/bin/node, systemd and Caddy 2.8 or newer (the example uses the basic_auth directive). Use a dedicated unprivileged system user and group named karya. Set its private home to /var/lib/karya with mode 0700. Deploy the source to /opt/karya, root-owned and readable to the service. The VM needs the web, services and tools/codex-pc directories. It does not need Android files or any Windows session. Install the CLI as part of the deployment.

    cd /opt/karya/tools/codex-pc
    npm install --no-save --no-audit --no-fund @openai/codex@0.178.0
    sudo -u karya -H node node_modules/@openai/codex/bin/codex.js login --device-auth
    sudo -u karya -H node node_modules/@openai/codex/bin/codex.js login status

Complete verification directly with OpenAI. Workspace controls may restrict device login. Keep the login in the service account home, never in a repository. No need to copy an existing desktop token.

Set /etc/karya.env to mode 0600, root owned, with KARYA_ORIGIN set to the exact HTTPS origin without trailing slash, KARYA_CODEX=1, a new ELEVENLABS_API_KEY and KARYA_GATEWAY set to a new high-entropy random value of at least 32 characters. Keep secret values out of logs. Supply that same gateway value securely to Caddy through a separate root-only file, for example /etc/caddy/karya-gateway.env (root owned, mode 0600) containing only KARYA_GATEWAY=the same value. Run sudo systemctl edit caddy and add:

    [Service]
    EnvironmentFile=/etc/caddy/karya-gateway.env

Then run sudo systemctl daemon-reload and sudo systemctl restart caddy. systemd reads the file as root, so the caddy user never needs read access. Never put the value in the Caddyfile itself. In deploy/Caddyfile.example replace the hostname and password hash using caddy hash-password. Keep the authentication block. Restrict network access to approved users and administration paths. The app binds to localhost and rejects cloud requests missing the gateway header. Use HTTPS only and keep the server private.

Install deploy/karya.service as /etc/systemd/system/karya.service. Validate the Caddy config, then enable the gateway and service. Check the logs with journalctl -u karya. Require authentication for every route. Test that unauthenticated HTTPS returns 401 and a direct backend request without the gateway header returns 403. Only enable the browser's Cloud settings after confirming owner-only access.

## Processing and limitations

Local mode (npm start or Start-Karya.cmd without KARYA_ORIGIN) has no login or gateway check. It is safe only on loopback for one person at that computer. Never expose or forward port 4173.

Recording and ElevenLabs transcription currently require the phone tab to stay open until its transcript uploads. After upload, the server watches pending transcripts, runs Codex, validates source quotations, saves notes and tasks and returns them through browser sync. Reopen the same mobile website to collect the result. Use an example like “Neha कल intro revise कर देना। Rohit already sent the report.” Expect one new task for Neha.

A single persistent JSON store under KARYA_DATA holds the workspace. Sync uploads are capped at 3,800,000 bytes (HTTP 413 with {"error":"Workspace too large"}), the stored workspace at 4,000,000 bytes and each CLI job at 120,000 characters. Each save keeps the previous copy as workspace.json.bak, used automatically if workspace.json is unreadable. Back it up securely. A meeting that cannot be processed is marked relay "failed" with a short relayError code and skipped, so later meetings continue. Oversize transcripts, unmatched source quotes and storage limits fail at once. Timeouts, login, limit and network errors retry after 5 and 20 minutes, then fail after 3 attempts. Codex is never re-run for a failed meeting. Check journalctl for the meeting id and reason before re-queuing it. The VM worker does not yet use cross-meeting memory, nor does it sync with the original Sites storage. The original Android relay uses the existing site’s sign-in. Changing its URL alone is insufficient for this gateway. Never hardcode credentials.

For a larger release add a durable multi-user database, independent retry and quarantine policies, per-user permissions and approved commercial inference credentials. No paid or multi-user rollout is included.
