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
On PR and push: checkout and runtime setup use immutable action commits; Node uses the exact version in `.nvmrc`; the PostgreSQL service image is pinned by version and digest. CI runs `pnpm install --frozen-lockfile`, Prisma generate, format check, lint, typecheck, unit test, isolated PostgreSQL integration/eval tests, Playwright E2E, and production builds. The final image gate builds API/web OCI archives from the tested commit with BuildKit SBOM and provenance attestations, then scans those exact archives for fixed critical/high vulnerabilities. The archives and attestations are ephemeral CI outputs: nothing is pushed or published, and durable registry/artifact retention needs an owner-approved destination. No paid APIs or production secrets belong in CI.

Deployment is manual through the protected `production` environment after CI and release review. There is no CI-success auto-deploy trigger. Verify images and required environment, keep the previous image reference and a database backup, run migration once, start services, then verify readiness and smoke flows. Enable public access only after release gates pass. Do not claim CI is configured until an actual workflow run passes.

## GitHub Actions deploy (`.github/workflows/deploy.yml`)
The deploy workflow supports manual `workflow_dispatch` for a reviewed branch, tag, or SHA and is gated by the `production` environment. It does not deploy automatically after CI. The workflow clones/pulls the repo on the VPS, verifies the rootless `private` Docker context, builds images, optionally runs `prisma migrate deploy`, restarts the fixed `voice-studio` Compose project, and waits for `/readyz` plus web/API smoke checks.

Required secrets (3):
- `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` (private key, no passphrase).

Optional repository variables: `DEPLOY_PORT` (default 22), `DEPLOY_PATH` (default `/root/voice-studio`).

`DEPLOY_KNOWN_HOSTS` is required. The workflow writes this reviewed `ssh-keyscan` output to `~/.ssh/known_hosts` and uses `StrictHostKeyChecking=yes` for both the preflight and deploy connections. If the secret is missing, deployment stops before connecting; trust-on-first-use is not supported.

The workflow always uses the host-Nginx topology: `compose.yml` plus `compose.shared.yml`, project name `voice-studio`, and web loopback port `3010`. It never accepts a frozen environment snapshot override. Every remote operation is invoked as `docker --context private ...`; before deployment the workflow checks `Docker info` for a rootless security option and aborts if the context is missing or not rootless. This prevents accidental operations against the default daemon that hosts other production applications.

The web image takes `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SERVICE_OPERATOR`, `NEXT_PUBLIC_PRIVACY_CONTACT`, and transcript/booking retention values as **build args** (Compose reads them from `infra/env/api.env`), because Next inlines `NEXT_PUBLIC_*` at build time. The API receives the same server-side env file through `env_file`. Set the actual service operator name and monitored privacy contact; production public mode fails closed when either is missing. Configure Clerk's webhook URL at `https://<app-origin>/api/webhooks/clerk`, subscribe to `user.deleted`, and put its signing secret in `CLERK_WEBHOOK_SIGNING_SECRET`. Verify deletion and replay in staging. Account merges are unsupported by the current lifecycle handler and must remain disabled until a merge-aware migration exists. The server must have `infra/env/api.env` (from the example, with reviewed production values) before the first deploy; it is gitignored. Do not use `/root/voice-studio-private-env.yml`; it is a migration artifact and can freeze stale public values.

Rollback: re-run the protected workflow with the previous known-good commit SHA. The workflow's `ref` input is the rollback mechanism; it rebuilds and restarts only the rootless `voice-studio` project. For schema changes, restore a compatible database backup only with owner approval and an expand/contract migration plan.

## Runbook
1. Assign primary/backup incident owners and a monitored channel; inspect VPS and existing services, choose DB (Neon default; self-host only with backup capacity), domain and TLS.
2. Create staging config and run `docker compose config` without exposing rendered secrets to logs. Build/pull images; apply staging migrations. Verify `/healthz`, `/readyz`, auth and mock/private demo.
3. Owner approves OpenAI model/prices/budget, credentials and limited real private smoke; verify key scopes, no public traffic. Test mic on HTTPS and real browser voice. Check logs, memory, latency and error handling.
4. Back up DB before prod migrations; apply `migrate deploy`; start containers; verify release SHA and basic flows; enable public flag only with owner approval and controls. Use a fictional agent, revoke after demo if needed.
5. Rollback: turn off public, restore previous compatible image tag; schema must remain backward compatible (expand/contract); do not blindly restore backup or reverse destructive migration; assess data and get approval. For severe incident stop inference and rotate keys.
6. Backups: Neon backup capabilities depend on plan; arrange encrypted daily logical export or VPS pg_dump, keep 7 daily snapshots off-host if available. Test restoration to isolated DB; document RPO 24h target, recovery time measured not promised. Never expose backups. Retention job runs daily (cron/systemd or app command), dry-run first, purges scoped expired sessions/bookings per policy, no paid requests. Log rotation and resource alerts. Route structured `appointment_notification_failed`, `appointment_notification_batch_failed`, and `retention_run_failed` error events to the operator alert channel. Run `pnpm --filter @voice/api notifications:status` to inspect outbox counts and recent failed IDs without customer contact data. Monitor disk usage, DB connections, 429/5xx and cost counters.

## Capacity validation
The API turn limiter is process-local and the supported topology remains one API instance. Do not raise replica count or concurrency until the limiter is shared across instances or moved to a gateway. Before beta, run a controlled workload against the selected staging size and record the test profile, achieved throughput, p50/p95 latency, error and rejection rates, peak API memory/CPU, DB connections, provider-call count, and spend. Include a recovery phase after load stops and verify all in-flight turns drain and capacity returns. No throughput target is claimed until measured on the selected host and database.

## Release acceptance
HTTPS, readiness, migrations, auth, no public secret, rate limits, backup restore tested, public revocation, controlled real provider tests, spending caps, resource headroom and rollback plan. VPS assumptions unresolved until owner supplies specs. Do not run production workload from this document alone.

Record every pass, blocker, environment and approver in [`docs/RELEASE-CHECKLIST.md`](RELEASE-CHECKLIST.md). Production remains unapproved until that record is complete for the exact release SHA.
