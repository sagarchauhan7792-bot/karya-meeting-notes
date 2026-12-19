-- Phone reminders (Web Push). One row per subscribed browser; next_at = next reminder time in UTC milliseconds.
-- digest = open dated tasks and review count per user, written at every sync, read by the reminder (see worker/api.js).
-- Apply: npx wrangler d1 migrations apply karya-db --remote
CREATE TABLE IF NOT EXISTS push(endpoint TEXT PRIMARY KEY, user TEXT NOT NULL, origin TEXT NOT NULL, hh INTEGER NOT NULL, mm INTEGER NOT NULL, tzo INTEGER NOT NULL, next_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS push_next ON push(next_at);
CREATE TABLE IF NOT EXISTS digest(user TEXT PRIMARY KEY, value TEXT NOT NULL);
