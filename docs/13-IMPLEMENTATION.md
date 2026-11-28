# 13 — Autonomous implementation milestones

The agent must work in order, checking dependencies and updating PROGRESS.md. The following are executable engineering tasks, not claims of implemented work. All milestones local unless explicitly approved. Keep PRD acceptance IDs in test names or traceability table.

## M00 — Scaffold and baseline
Dependencies: none. Inspect repo. Initialize pnpm/Turbo, apps web/API, packages contracts/engine/db, strict TS, lint/format, env parser, test scripts, `.gitignore`, `.env.example`, local postgres compose, health routes, minimal web route. Pin versions, document commands. Set up CI mock checks. No real external keys. Gate: frozen install, lint/typecheck/test/build, API health, local DB connectivity. Record decisions and dependency versions.

## M01 — Voice engine spike (V0.1)
Depends M00. Create interfaces and deterministic mock providers; pure orchestrator with text/audio entry, bounded timeout, no tools yet. Build dev-only local playground route (remove or protect before V0.2), mic capture, text fallback, SpeechSynthesis, UI state machine. Use fixture audio, no live calls. Implement Groq/OpenAI adapters with request-shape tests (mock SDK) behind flags; validate model ID config. Optional approved private smoke test can wait. Gate: local voice/text turn, error handling, mic cleanup, provider adapters compile, no credentials needed. P04/P11 partial.

## M02 — Identity, agent CRUD and persistence
Depends M01. Prisma User/Agent/Session schema, migrations and unique constraints. Clerk integration, owner middleware, scoped repositories, strict config contracts, dashboard agent form/list/edit/archive. Private session snapshot and expiry; test auth isolated. Gate P01–P03; owner B cannot access A; five-agent cap works under concurrency; snapshots unchanged after edit. Clerk live login test pending credentials if unavailable.

## M03 — Sessions, turn reliability and history (V0.2)
Depends M02. Add Turn, UsageBucket, ToolExecution; leases, input hashing, quota reservations, deadlines, status mapping; context manager, transcript save and owner history, deletion; move playground to protected route, remove spike endpoint. Implement media validation and upload limit. API + UI error states, accessibility and text fallback. Gate P04–P06/P11/P14–P16 private, E18–E21/E24/E26/E28/E29; no real bookings; session expiry and duplicate turn tests. Never run paid provider automatically.

## M04 — Tools and booking
Depends M03. Add Slot/Offer/Appointment schema and constraints. Owner slot UI and list/cancel/delete bookings. Tool registry strict schemas, allowlist, max calls, safe traces, platform instructions; availability and offer tools. Confirm/decline endpoint with transaction, sandbox private receipts; canonical UI confirmation card. Gate P07/P08/P11, E01–E17/E25; private never inserts Appointment; integration tests use seeded PUBLIC sessions via fixture only until publishing exists; simultaneous booking unique index test. No generic integrations.

## M05 — Publish, anonymous access and limits (V0.3 → V1.0)
Depends M04. Public slug/snapshot/republish/unpublish, revocation, token hashes, consent notices, public /talk page, same-origin API, public rate limits and spend reservation enforcement, kill switch. Global public disabled by default; test-only enable using mocks and NODE_ENV=test. Build analytics and retention command. Gate P09–P14/P17, E22/E23/E27/E30, full E2E text/mic fixture and booking race. No public prod launch. Validate that mock cannot publish externally in production. Mock-only testing public server binds localhost.

## M06 — Quality, evaluations and release candidate
Depends M05. Finish 30 cases, integration/e2e coverage, documentation, API contract tests, UX responsive and accessibility pass. Dockerfiles/compose/dev/prod, Nginx config, CI, runbook, backup/restore test local. Validate environment startup and secrets handling. Add owner-facing privacy notice with actual policy/placeholder contact marked launch blocker. Gate all local P01–P18 checks (external auth/live/deploy may remain blocked). Write test report and README setup, screenshot/demo instructions; report actual pass/fail not invented.

## M07 — Owner-approved live validation and deployment (V1.0 release)
Depends M06 and explicit owner approval. Gather VPS specs/domain, choose DB and backup plan, set model and budget, create staging secrets, live Clerk login and limited inference smoke, evaluate real responses/audio, verify HTTPS and Nginx, resource utilization, restore test, rate limits, cost caps and privacy notice. Deploy immutable release only after approval. Enable public only after launch checklist; confirm revocation. Gate actual production readiness P01–P18. If owner does not approve, stop at release candidate and report no live deployment/spend. Future versions not started.

## Standard verification commands (implement as root scripts)
```bash
pnpm install --frozen-lockfile
pnpm db:generate
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm eval
pnpm test:e2e
pnpm build
```
Document isolated DB setup (`docker compose -f compose.dev.yml up -d postgres`, test DB creation and migrations) and Playwright browser install. Initial scaffold can run non-frozen install only to create lockfile. Never point integration/e2e at prod. No hidden test skips. CI runs same commands. If a command isn't relevant yet, record it as not implemented and add at earliest milestone.

## Definition of done per task
Code compiles; strict schemas and auth applied; happy path plus failure test; no unexpected new deps; documented env/setup; no real secret; user changes preserved; test outputs recorded. Include exact file paths and acceptance IDs; write remaining tasks in PROGRESS.md. Do not use time-based estimates as reason to skip security or correctness.
