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

## Runbook
1. Inspect VPS and existing services, choose DB (Neon default; self-host only with backup capacity), domain and TLS.
2. Create staging config and run `docker compose config` without exposing rendered secrets to logs. Build/pull images; apply staging migrations. Verify `/healthz`, `/readyz`, auth and mock/private demo.
3. Owner approves OpenAI model/prices/budget, credentials and limited real private smoke; verify key scopes, no public traffic. Test mic on HTTPS and real browser voice. Check logs, memory, latency and error handling.
4. Back up DB before prod migrations; apply `migrate deploy`; start containers; verify release SHA and basic flows; enable public flag only with owner approval and controls. Use a fictional agent, revoke after demo if needed.
5. Rollback: turn off public, restore previous compatible image tag; schema must remain backward compatible (expand/contract); do not blindly restore backup or reverse destructive migration; assess data and get approval. For severe incident stop inference and rotate keys.
6. Backups: Neon backup capabilities depend on plan; arrange encrypted daily logical export or VPS pg_dump, keep 7 daily snapshots off-host if available. Test restoration to isolated DB; document RPO 24h target, recovery time measured not promised. Never expose backups. Retention job runs daily (cron/systemd or app command), dry-run first, purges scoped expired sessions/bookings per policy, no paid requests. Log rotation and resource alerts. Monitor disk usage, DB connections, 429/5xx and cost counters.

## Release acceptance
HTTPS, readiness, migrations, auth, no public secret, rate limits, backup restore tested, public revocation, controlled real provider tests, spending caps, resource headroom and rollback plan. VPS assumptions unresolved until owner supplies specs. Do not run production workload from this document alone.
