# 11 — VPS deployment and operations

## Preconditions and assumptions
The owner has a VPS but CPU, RAM, disk, OS, firewall, domain, existing workloads and backup setup are unknown. Do not SSH, install, expose, migrate production or deploy without approval. First gather `uname -a`, `cat /etc/os-release`, `nproc`, `free -h`, `df -h`, `docker version`, `docker compose version`, existing ports via `ss -lnt`, and domain/DNS status. Do not print secrets. Suggested starting capacity 2 vCPU/2–4 GB RAM for web/API with external DB, subject to measured usage; local DB and builds may require more. No GPU required. If resources are tight, build images in CI, use Neon, reduce concurrency. Use a staging environment separate from production.

## Compose topology
`web` Next standalone, `api` Express, `nginx` or existing host Nginx, optional `postgres` profile for local/self-hosted DB. Only Nginx exposes 80/443; services share private network. Do not publish 5432 or 4000 to internet. Run non-root app users; minimal images, health checks, restart unless-stopped, memory limits appropriate to measured VPS. Secrets injected via protected env file or secret store outside git; no build-time secrets in images. Next public Clerk publishable key can be supplied at build time, secret only server runtime. Build images with multi-stage Dockerfiles and pinned Node/pnpm; `turbo prune` or equivalent ensures workspace dependencies. Copy standalone Next output and static/public assets correctly. API production build compiled JS. Migration runs as one-shot container using same tagged image or dedicated migration image containing Prisma CLI; do not run migration concurrently in every API replica.

Illustrative topology (agent must implement and validate real compose):
```yaml
services:
  web:
    image: ${WEB_IMAGE}
    expose: ["3000"]
    restart: unless-stopped
  api:
    image: ${API_IMAGE}
    env_file: /etc/voice-studio/api.env
    expose: ["4000"]
    restart: unless-stopped
  nginx:
    image: nginx:stable-alpine
    ports: ["80:80", "443:443"]
    volumes:
      - ./infra/nginx/conf.d:/etc/nginx/conf.d:ro
      - /etc/letsencrypt:/etc/letsencrypt:ro
    restart: unless-stopped
```
This is a conceptual snippet, not a complete deployable compose. If host already has reverse proxy, bind web/API only to loopback and configure existing Nginx instead; don't collide with ports. Use proper TLS certificate setup via existing certbot/ACME process; HTTPS essential for browser mic. Never start production with test auth.

## Reverse proxy
Route `/api/v1/` to API without rewriting prefix; all else to web. Set `client_max_body_size 6m` to allow multipart overhead, request/read timeout ~45s or greater than 35s app deadline; enforce app limits independently. Set `Host`, `X-Forwarded-Proto`, `X-Real-IP`, overwrite `X-Forwarded-For` with verified client IP for single proxy; configure Express trusted proxy to specific network/hop only. HTTPS redirect; HSTS after verifying TLS; CSP tuned for Clerk and actual scripts (avoid broad wildcard), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy: microphone=(self)`, frame-ancestors none unless later embedding. No proxy logging of authorization or bodies. `/healthz`, `/readyz` available internally; public generic health only if needed.

## CI pipeline
On PR and push: checkout, setup pinned Node/pnpm, `pnpm install --frozen-lockfile`, Prisma generate, format check, lint, typecheck, unit test; isolated PostgreSQL service, migrate, integration/eval mock tests, Playwright E2E, production build. No paid APIs/secrets for CI. On approved release: build immutable web/API images tagged commit SHA; scan dependencies/images, optionally publish registry after user approves. Manual protected deploy workflow only after review, no auto SSH by default. Verify images and required env. Keep previous image tag and database backup. Run migration once, start new containers, readiness and smoke test, then enable public only after gates. Do not claim CI is configured until actual workflow passes.

## GitHub Actions deploy (`.github/workflows/deploy.yml`)
The deploy workflow runs automatically after the `CI` workflow succeeds on `main`, using that CI run's exact commit SHA. It also supports manual `workflow_dispatch` for controlled redeploys and is gated by the `production` environment. The workflow clones/pulls the repo on the VPS, verifies the rootless `private` Docker context, builds images, optionally runs `prisma migrate deploy`, restarts the fixed `voice-studio` Compose project, and waits for `/readyz` plus web/API smoke checks.

Required secrets (3):
- `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` (private key, no passphrase).

Optional repository variables: `DEPLOY_PORT` (default 22), `DEPLOY_PATH` (default `/root/voice-studio`).

`DEPLOY_KNOWN_HOSTS` is intentionally **not** required: the job pins the host key on first contact with `StrictHostKeyChecking=accept-new`, then uses `StrictHostKeyChecking=yes` for the real deploy. This is trust-on-first-use — acceptable for a single controlled VPS, but a determined active MITM at deploy time could inject a key. (`ssh-keyscan` was tried first but returned no host keys against this host.) If the owner wants pinning, add a `DEPLOY_KNOWN_HOSTS` secret and write it to `~/.ssh/known_hosts` instead.

The workflow always uses the host-Nginx topology: `compose.yml` plus `compose.shared.yml`, project name `voice-studio`, and web loopback port `3010`. It never accepts a frozen environment snapshot override. Every remote operation is invoked as `docker --context private ...`; before deployment the workflow checks `Docker info` for a rootless security option and aborts if the context is missing or not rootless. This prevents accidental operations against the default daemon that hosts other production applications.

The web image takes `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `NEXT_PUBLIC_APP_URL`, and `NEXT_PUBLIC_PRIVACY_CONTACT` as **build args** (Compose reads them from `infra/env/api.env`), because Next inlines `NEXT_PUBLIC_*` at build time. The API receives the same server-side env file through `env_file`. The server must have `infra/env/api.env` (from the example, with reviewed production values) before the first deploy; it is gitignored. Do not use `/root/voice-studio-private-env.yml`; it is a migration artifact and can freeze stale public values.

Rollback: re-run the protected workflow with the previous known-good commit SHA. The workflow's `ref` input is the rollback mechanism; it rebuilds and restarts only the rootless `voice-studio` project. For schema changes, restore a compatible database backup only with owner approval and an expand/contract migration plan.

## Runbook
1. Inspect VPS and existing services, choose DB (Neon default; self-host only with backup capacity), domain and TLS.
2. Create staging config and run `docker compose config` without exposing rendered secrets to logs. Build/pull images; apply staging migrations. Verify `/healthz`, `/readyz`, auth and mock/private demo.
3. Owner approves OpenAI model/prices/budget, credentials and limited real private smoke; verify key scopes, no public traffic. Test mic on HTTPS and real browser voice. Check logs, memory, latency and error handling.
4. Back up DB before prod migrations; apply `migrate deploy`; start containers; verify release SHA and basic flows; enable public flag only with owner approval and controls. Use a fictional agent, revoke after demo if needed.
5. Rollback: turn off public, restore previous compatible image tag; schema must remain backward compatible (expand/contract); do not blindly restore backup or reverse destructive migration; assess data and get approval. For severe incident stop inference and rotate keys.
6. Backups: Neon backup capabilities depend on plan; arrange encrypted daily logical export or VPS pg_dump, keep 7 daily snapshots off-host if available. Test restoration to isolated DB; document RPO 24h target, recovery time measured not promised. Never expose backups. Retention job runs daily (cron/systemd or app command), dry-run first, purges scoped expired sessions/bookings per policy, no paid requests. Log rotation and resource alerts. Monitor disk usage, DB connections, 429/5xx and cost counters.

## Release acceptance
HTTPS, readiness, migrations, auth, no public secret, rate limits, backup restore tested, public revocation, controlled real provider tests, spending caps, resource headroom and rollback plan. VPS assumptions unresolved until owner supplies specs. Do not run production workload from this document alone.
