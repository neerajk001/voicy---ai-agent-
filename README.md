# Voice Studio — implementation specification

A small Voice AI Agent Builder inspired by Vapi, not a speech-generation or model-training service. Revision 1.0 | 24 November 2026.

**Outcome:** independently create, test and publish a conversational browser receptionist that answers business questions and books real slots in its own database. Users can review sessions and bookings. The core value is the agent harness: speech → text → reasoning/tools → text → speech, with measurable reliability.

## How to use this pack
Extract the ZIP into the project repository root (merge carefully if files already exist). `AGENTS.md` must sit at the root; keep the `docs/` directory intact. Open the repository in Codex or your coding agent. Suggested prompt:

> Read AGENTS.md and every referenced document. Inspect this repository. Implement the earliest unfinished milestone in docs/13-IMPLEMENTATION.md, then proceed through V1.0 in dependency order. Use mock providers and local test data first; run and report the gates for every milestone. Do not deploy, spend money, use live credentials or implement deferred versions without explicit approval. Keep docs/PROGRESS.md current and stop only for a material blocker that cannot be isolated.

## Document index
| File | Purpose |
|---|---|
| AGENTS.md | Autonomous agent operating rules |
| docs/01-PRD.md | Product, stories, requirements and acceptance |
| docs/02-ROADMAP.md | Version boundaries and release gates |
| docs/03-STACK-ARCHITECTURE.md | Stack, HLD, runtime and repo layout |
| docs/04-DATABASE.md | Data model, keys, constraints, transactions |
| docs/05-API.md | HTTP endpoints, auth, request/response shapes |
| docs/06-VOICE-ENGINE.md | LLD, provider adapters, runtime, retries |
| docs/07-TOOLS-BOOKING.md | Tool schemas and booking consistency |
| docs/08-FRONTEND.md | Pages, user flows, design and accessibility |
| docs/09-SECURITY-COST.md | Threat model, privacy, quotas and spend |
| docs/10-TESTS-EVALS.md | Tests, fixtures, evaluations and metrics |
| docs/11-DEPLOYMENT.md | VPS, Docker, Nginx, CI/CD and operations |
| docs/12-ENV-CONFIG.md | Configuration, secrets and limits |
| docs/13-IMPLEMENTATION.md | Ordered executable milestone checklist |
| docs/14-REFERENCES.md | Official references and verification policy |
| docs/DECISIONS.md | Initial architecture decisions and assumptions |
| docs/PROGRESS.md | Implementation ledger (initially not started) |

## Local development (M00 scaffold)

Prerequisites: Node 22 (see `.nvmrc`), pnpm 10.32.1 (`corepack enable`), Docker for local PostgreSQL.

```bash
pnpm install --frozen-lockfile
cp .env.example .env                 # no real secrets; mock providers by default
pnpm dev:db                          # postgres:17-alpine on 127.0.0.1:5435
pnpm db:generate
pnpm db:migrate:dev                  # apply Prisma migrations
pnpm dev                             # web :3000, api :4000
```

Health checks: `curl http://localhost:4000/healthz` and `curl http://localhost:4000/readyz` (readiness queries PostgreSQL). Host port 5435 is used because 5432/5433/5434 may already be in use on the development machine; change `compose.dev.yml` and `DATABASE_URL` together.

Public beta controls (M05): publishing copies the draft into an immutable snapshot and returns an opaque /talk/<slug> link; republishing rotates the slug, and unpublishing/archiving revokes active public sessions. Public visitors must consent (
oticeVersion 1) before a scoped 32-byte session token is issued; tokens are hashed at rest and never placed in URLs. The kill switch (PUBLIC_ENABLED=false), HMAC'd IP limits, per-IP/agent/global daily turn buckets and transcript/booking retention are wired. pnpm retention -- --dry-run (or with --dry-run omitted to purge) applies the retention policy. PUBLIC_ENABLED=true with mock AI is rejected for production publishing; live public inference also requires non-zero budgets. Analytics are available at /agents/<id>/analytics.\n\nOwner booking tools (M04): /agents/<id>/slots manages fixed 30-minute UTC-grid slots (entered in the agent timezone), /agents/<id>/appointments lists real bookings, and the playground shows a canonical Confirm/Decline card whenever the model proposes a slot. Private confirmations are sandbox receipts and never create appointments; public sessions (fixture-only until M05 publishing) commit atomically with a per-slot unique index. The default mock model does not request tools, so booking-card flows require a live model (approved separately) or the scripted tool-calling test suites.

Private playground (M03, owner-authenticated): open `/agents/<id>/playground` after signing in. Start a test session (explicit consent), record up to 30 s or type, and the reply is spoken with browser SpeechSynthesis. Turns are persisted with the session and visible under `/agents/<id>/sessions`; owners can delete a session and its transcript. Audio is not retained, no appointments are created, and the old `/dev/playground` spike route has been removed. Mock providers answer by default; live providers require `AI_MODE=live`, `ALLOW_LIVE_AI=true` and configured keys. Server-side audio MIME/size checks always apply, and decoded duration is rejected above `MAX_AUDIO_SECONDS` when the container reports it.

### Owner auth (M02)

- API reads `CLERK_SECRET_KEY` / `CLERK_PUBLISHABLE_KEY` from the root `.env`. With `AUTH_MODE=clerk` and no keys, every owner API request returns `503 SERVICE_UNAVAILABLE` (no bypass).
- Web reads `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY` from `apps/web/.env.local` (next to `apps/web`). Without them, dashboard and agent pages render a setup notice; no mock web auth exists.
- `AUTH_MODE=test` is rejected unless `NODE_ENV=test`; tests send `x-test-user-id` to the API. Live Clerk login remains a blocked integration until real keys are supplied.

### Release-candidate checks (M06)

`ash
pnpm test          # unit
pnpm test:integration
pnpm eval          # 30 deterministic eval cases; writes tests/evals/report.*
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e      # public consent + typed turn (TEST_DATABASE_URL required)
pnpm retention -- --dry-run
`

Container images:

`ash
docker build -f infra/docker/api.Dockerfile -t voice-api:rc .
docker build -f infra/docker/web.Dockerfile -t voice-web:rc .
docker compose -f compose.yml config
`

Copy infra/env/api.env.example to infra/env/api.env for compose. The web app proxies
/api/v1/* at runtime through API_INTERNAL_URL, so the same image works in dev and Docker. See
docs/OPERATIONS.md for the runbook, backup/restore drill, Nginx/TLS notes and launch blockers, and
docs/TEST-REPORT.md for actual gate results and known gaps.

### Database and integration tests

```bash
# dev database (already in compose.dev.yml)
pnpm db:migrate:dev

# dedicated local test database (create once)
docker compose -f compose.dev.yml exec -T postgres createdb -U voice voice_studio_test
export TEST_DATABASE_URL='postgresql://voice:voice@localhost:5435/voice_studio_test?schema=public'
pnpm test:integration
```

`pnpm test` runs unit tests only; `pnpm test:integration` builds workspace packages, applies migrations to `TEST_DATABASE_URL`, and runs real-PostgreSQL tests (tenant isolation, five-agent concurrency cap, immutable session snapshots). CI creates `voice_studio_test` and runs both suites.

Verification gates:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Not implemented yet (by milestone order): `eval`, `test:e2e`. No live Clerk/OpenAI/Groq calls, no public access, budgets default to disabled.

## Decisions based on the conversation
Existing VPS and OpenAI API access; no new paid hosting or telephony required. Turborepo/pnpm, Next.js, Express, PostgreSQL/Prisma, Clerk Google sign-in, optional Groq transcription, OpenAI Responses for reasoning, browser speech synthesis. Default local inference mode is mock. The VPS CPU/RAM, OS, domain and monthly AI budget are unknown; the agent must not assume production capacity or spend authorization. Neon is the recommended first hosted DB; VPS PostgreSQL is an alternative. Default V1 public publishing is disabled until launch gates pass. All numeric limits are initial proposed product defaults, not measured performance or provider guarantees.

This pack specifies an application; it does not contain the implemented app, paid API credits, actual deployment, or verified load-test results.



