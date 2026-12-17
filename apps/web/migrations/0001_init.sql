-- Synced workspace, one row per user key ('karya/<user>/workspace.json'). value = JSON records (max 2,000,000 bytes per D1 row).
-- Apply: npx wrangler d1 migrations apply karya-db --remote
CREATE TABLE IF NOT EXISTS workspace(key TEXT PRIMARY KEY, etag TEXT NOT NULL, value TEXT NOT NULL);
