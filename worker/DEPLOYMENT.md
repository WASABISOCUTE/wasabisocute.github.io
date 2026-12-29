# Deployment & Rollback Guide — `gameuid-api`

## 1. Prerequisites

- Cloudflare account with Worker `gameuid-api` and D1 database `gameuid-db` (binding `DB`).
- Existing `RECAPTCHA` secret already stored in Worker secrets.
- Node.js 20+ and Wrangler CLI (`npx wrangler`).

## 2. Configure `wrangler.toml`

Update `database_id` in `worker/wrangler.toml` with the actual UUID of `gameuid-db`:

```powershell
cd worker
npx wrangler d1 list
```

## 3. Configure Required Secrets (Never Commit to GitHub)

Generate strong random values locally and store them in Cloudflare Worker secrets:

```powershell
# Generate a strong ADMIN_TOKEN and IP_HASH_SALT
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"

# Upload secrets to Cloudflare
npx wrangler secret put ADMIN_TOKEN
npx wrangler secret put IP_HASH_SALT

# Confirm existing secrets (names only, never values)
npx wrangler secret list
```

Ensure `RECAPTCHA` appears in `wrangler secret list`.

## 4. Run Unit Tests & Local Verification

```powershell
cd worker
npm test
```

For local end-to-end testing with Wrangler:
1. Copy `.dev.vars.example` to `.dev.vars` and fill in test values (`.dev.vars` is gitignored).
2. Create the existing schema locally (do **not** run against production if tables already exist):
   ```powershell
   npx wrangler d1 execute gameuid-db --local --command "CREATE TABLE IF NOT EXISTS submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, game_name TEXT NOT NULL, uid TEXT NOT NULL, name TEXT DEFAULT 'Anonymous', message TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')), status TEXT NOT NULL DEFAULT 'unread'); CREATE INDEX IF NOT EXISTS idx_submissions_created_at ON submissions(created_at); CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status); CREATE TABLE IF NOT EXISTS submission_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, ip_hash TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT (unixepoch())); CREATE INDEX IF NOT EXISTS idx_attempts_ip_time ON submission_attempts(ip_hash, created_at);"
   ```
3. Run `npm run dev` and test endpoints against `http://localhost:8787`.

## 5. Deploy Worker to Production

Always test the deployed Worker API **before** publishing the updated frontend.

```powershell
cd worker
npx wrangler deploy
```

Smoke-test production endpoints:

```powershell
# Health check -> 200 OK
curl.exe -i https://gameuid-api.wasabisocute.workers.dev/api/health

# CORS preflight from allowed origin -> 204 with Access-Control-Allow-Origin
curl.exe -i -X OPTIONS -H "Origin: https://wasabisocute.github.io" -H "Access-Control-Request-Method: POST" https://gameuid-api.wasabisocute.workers.dev/api/submissions

# Protected admin endpoint without token -> 401 Unauthorized
curl.exe -i https://gameuid-api.wasabisocute.workers.dev/api/admin/submissions
```

Open `https://gameuid-api.wasabisocute.workers.dev/admin` in a browser and verify login, listing, inspection, mark-as-read, and delete.

## 6. Rollback Procedures

### Worker Rollback
Revert to the previously deployed Worker version instantly:

```powershell
cd worker
npx wrangler deployments list
npx wrangler rollback
```

### Frontend Rollback
If the updated `gameuid.html` encounters issues on GitHub Pages, revert the commit and push:

```powershell
git revert <commit-sha>
git push origin main
```

### Database Safety
This implementation performs **no destructive database migrations**. Existing `submissions` and `submission_attempts` tables remain intact during both deploy and rollback.
