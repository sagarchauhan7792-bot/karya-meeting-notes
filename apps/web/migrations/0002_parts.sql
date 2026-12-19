-- Workspace text beyond the first 600,000 characters (one D1 row holds at most 2,000,000 bytes). See store() in worker/api.js.
-- Rows are tagged with the etag of the write that created them; a write deletes the old parts in the same batch.
-- Apply: npx wrangler d1 migrations apply karya-db --remote
CREATE TABLE IF NOT EXISTS workspace_part(key TEXT NOT NULL, n INTEGER NOT NULL, etag TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(key,n));
