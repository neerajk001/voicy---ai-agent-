# Operations runbook (release candidate)

Scope: local/staging operations for Voice Studio V1.0 release candidate. No production credentials,
DNS changes, paid inference or public launch are included. M07 requires explicit owner approval.

## 1. Prerequisites

- Node 22 (`.nvmrc`), pnpm 10.32.1 (`corepack enable`), Docker.
- PostgreSQL 17 for dev/test; hosted PostgreSQL (Neon recommended) for staging/production.
- For real sign-in/live voice: Clerk application keys and owner-approved OpenAI/Groq keys, model IDs
  and budgets. None are required for local mock runs.

## 2. Local setup

```bash
pnpm install --frozen-lockfile
cp .env.example .env
pnpm dev:db
pnpm db:migrate:dev
pnpm dev
```

Health: `curl http://localhost:4000/healthz`, `curl http://localhost:4000/readyz`.
Never point integration/e2e/retention at production data.

## 3. Verification gates

```bash
node scripts/audit-baseline.mjs --gates
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
# requires TEST_DATABASE_URL and a created test DB
pnpm test:integration
pnpm eval
pnpm build
pnpm exec playwright install chromium   # once
pnpm test:e2e                           # requires TEST_DATABASE_URL
```

`audit:baseline` writes an ignored JSON/Markdown evidence report under `tests/baseline/`. It records
runtime/tool versions and local gate outcomes without reading or printing credentials. A failed
Corepack/pnpm check is reported separately from direct local checks.

`pnpm eval` writes `tests/evals/report.json` and `report.md` from deterministic tests only; it is not
a live-model accuracy claim.

## 4. Database migrations

- Dev: `pnpm db:migrate:dev` (creates/applies migrations).
- Test: `TEST_DATABASE_URL=... pnpm --filter @voice/db exec prisma migrate deploy`.
- Staging/production: back up first, then run `migrate deploy` once from a one-shot container/job.
  Never use `prisma db push` in production. Rolling back a destructive migration requires a data
  assessment; prefer expand/contract migrations.

## 5. Retention job

```bash
pnpm retention -- --dry-run   # counts only
pnpm retention                # expires overdue sessions and purges per config
```

Transcripts default 30 days, bookings 90 days. Schedule daily with cron/systemd on the API host.
Backups may retain deleted rows until rotation.

## 6. Backups and restore (tested locally)

The following was executed against the local test database and produced identical row counts
(agents 1, sessions 1, turns 5, appointments 0) after restore:

```bash
docker compose -f compose.dev.yml exec -T postgres \
  pg_dump -U voice -d voice_studio_test --no-owner > backup.sql
docker compose -f compose.dev.yml exec -T postgres \
  psql -U voice -d postgres -c 'CREATE DATABASE voice_studio_restore'
docker compose -f compose.dev.yml exec -T postgres \
  psql -U voice -d voice_studio_restore -f - < backup.sql
```

Keep 7 encrypted daily backups off-host where available. Test restores quarterly/after schema
changes. Never expose backups or restore into production without approval.

## 7. Docker images and compose

```bash
docker build -f infra/docker/api.Dockerfile -t voice-api:rc .
docker build -f infra/docker/web.Dockerfile -t voice-web:rc .
docker compose -f compose.yml config
```

- API image includes workspace packages; web image uses Next standalone output.
- On `SIGTERM`/`SIGINT`, the API stops accepting new connections, drains active requests for up to
  20 seconds, then exits with a failure status if a connection remains stuck.
- The web app proxies `/api/v1/*` through a runtime route handler using `API_INTERNAL_URL`
  (compose sets `http://api:4000`), so the proxy target is not baked into the build.
- `compose.yml` expects `infra/env/api.env` (copy from `infra/env/api.env.example`; gitignored).
- Images were built locally and a two-container smoke (API + web on a user-defined network) returned
  public display JSON through the web proxy, web root 200 and `/talk/<slug>` 200 with mock data.

## 8. Nginx and TLS

`infra/nginx/conf.d/voice-studio.conf` routes `/api/v1/*`/`/healthz` to `api:4000` and everything
else to `web:3000`, sets `client_max_body_size 6m`, forwarding headers, and security headers.
Replace `voice.example.com` and provision certificates with the existing ACME/certbot process.
`nginx -t` was validated with temporary self-signed certificates (syntax OK). Only Nginx exposes
80/443; API/DB stay private. Configure Express `trust proxy` for the Nginx network before relying on
client IP limits.

## 9. Rollback and incident

1. Turn public access off (`PUBLIC_ENABLED=false`, restart API) and stop inference if abuse is suspected.
2. Restore the previous compatible image tag; keep schema backward compatible.
3. Do not reverse destructive migrations or restore a backup without assessing data loss and getting
   approval. Rotate provider/Clerk keys after a suspected leak.
4. Verify `/healthz`, `/readyz`, sign-in and a private mock session.

## 10. Launch blockers (must be closed before public production)

- Real Clerk keys + login smoke, and live provider/model/pricing validation (M07 approval).
- Deployment requires the reviewed `DEPLOY_KNOWN_HOSTS` repository secret; trust-on-first-use is not supported.
- Set per-turn cost ceilings and budgets; current public gate only denies zero budgets.
- Replace placeholder privacy contact and have the operator review the privacy notice.
- Configure Nginx `trust proxy`, HTTPS, HSTS/CSP review, and verify rate-limit IPs.
- Schedule retention; verify restore drill; confirm kill switch and revocation.
- Run the browser microphone/TTS manual check and the full E2E fixture including audio.
