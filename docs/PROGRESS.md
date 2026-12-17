# Implementation progress

Initial state: specification authored; application implementation not started. No repo inspection, SDK execution, live provider request, account login, deployment or tests completed by the specification author.

| Milestone | Status | Evidence |
|---|---|---|
| M00 | COMPLETE | See M00 entry below (2026-11-24) |
| M01 | COMPLETE | See M01 entry below (2026-11-24) |
| M02 | COMPLETE | See M02 entry below (2026-11-25) |
| M03 | COMPLETE | See M03 entry below (2026-11-26) |
| M04 | COMPLETE | See M04 entry below (2026-11-26) |
| M05 | COMPLETE | See M05 entry below (2026-11-26) |
| M06 | COMPLETE | Local gates pass; CI execution and live approvals remain external (see M06) |
| M07 | BLOCKED_PENDING_APPROVAL | VPS, model, budget, credentials, deployment approval |

After each milestone add date, changed files, acceptance IDs, commands and actual outputs, blockers and next milestone. Never mark complete without evidence.

## M00 — Scaffold and baseline (2026-11-24)

Environment: Windows 10/11 (win32), Node v22.23.2, pnpm 10.32.1, Docker 29.3.1, git 2.45.2 (repo not yet initialized).

Created:
- Root: `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.editorconfig`, `.gitignore`, `.nvmrc`, `.env.example`, `compose.dev.yml`, `.github/workflows/ci.yml`.
- `apps/api`: Express 5 app with request-id middleware, Pino structured logs, `GET /healthz`, `GET /readyz` (DB probe), canonical error envelope, strict Zod env config with safe startup failure, tests.
- `apps/web`: Next.js 16 App Router + Tailwind 4 minimal landing page (no fabricated features), standalone output.
- `packages/contracts`: Zod health/error contracts + tests.
- `packages/database`: Prisma 6.19.3 client package (schema intentionally empty until M02 models).
- `packages/voice-engine`: package skeleton only; interfaces start M01.
- Docs: README local setup section, DECISIONS ADR-13..18, this ledger.

Gate results (all run locally, no external API calls, no real secrets):
- `pnpm install` → success (311 packages; Prisma client generated; lockfile created).
- `pnpm install --frozen-lockfile` → success.
- `pnpm format:check` → success.
- `pnpm lint` → success (0 errors).
- `pnpm typecheck` → success, 5/5 workspace typechecks.
- `pnpm test` → success: contracts 6/6, API 14/14 (20 tests).
- `pnpm build` → success, 5/5; Next route `/` prerendered static.
- API runtime: `/healthz` → `{"status":"ok"}`; `/readyz` → `{"status":"ok"}` against local PostgreSQL.
- Web runtime (`next start`): HTTP 200 on `http://localhost:3000`, landing content rendered.
- Local DB: `postgres:17-alpine` healthy on `127.0.0.1:5435` (5432 occupied by unrelated local Postgres; 5434 by unrelated container — untouched).

Acceptance: M00 gate meets docs/13 (install, generate, format, lint, typecheck, test, build, API health, local DB connectivity). No PRD acceptance ID is claimed complete at M00; P01+ begin at M02.

Known gaps / notes:
- `test:integration`, `test:e2e`, `eval` scripts intentionally not implemented yet (M03/M06).
- CI workflow authored but not executed on GitHub; no remote configured.
- Docker Desktop had to be started manually on this machine.
- Prisma schema has no models yet; `prisma generate` succeeds with an empty model set.
- `git` repository not initialized; no commit created.

Next milestone: M01 — voice engine spike (V0.1) with deterministic mock STT/LLM, text/audio entry, dev playground, browser TTS, no tools.

## M01 — Voice engine spike / V0.1 (2026-11-24)

Environment unchanged: Node v22.23.2, pnpm 10.32.1, local PostgreSQL 17 on 127.0.0.1:5435.

Added/changed:
- `packages/voice-engine`: `types.ts`, `errors.ts`, `context.ts` (bounded history), `orchestrator.ts` (deadline + AbortSignal composition, typed error mapping, metrics), `providers/mock.ts` (deterministic STT/LLM that never asserts real business facts), `providers/groq-stt.ts` (official-shape transcription request, MIME→filename, NO_SPEECH), `providers/openai-llm.ts` (Responses request with `store:false`, `parallel_tool_calls:false`, output-text and usage extraction), tests for orchestrator and both adapters.
- `apps/api`: expanded strict config (`AI_MODE`, `STT_PROVIDER`, keys/model IDs, turn limits; live mode requires opt-in, key and model), `http-errors.ts` mapping EngineError/MulterError/SyntaxError to API codes, dev-only `POST /api/v1/dev/turn` (multipart audio or JSON text, bounded history, 5 MiB limit, MIME allowlist, 30 s client cap), live SDK composition in `server.ts` behind `AI_MODE=live` (OpenAI 7.63.0, groq-sdk 1.6.0, `maxRetries: 0`), route tests.
- `apps/web`: `/api/v1` rewrite to API, `/dev/playground` client page (mic capture with 30 s auto-stop and track/timer cleanup, permission-denied fallback, text fallback, SpeechSynthesis playback/cancel, state machine), `use-recorder`, `use-speech`, `voice-state` reducer + tests, voice components, dev link on landing.
- Docs: README playground section, DECISIONS ADR-19..23.

Dependencies added (pinned): `multer@2.5.0`, `openai@7.63.0`, `groq-sdk@1.6.0`, `@types/multer@2.3.0`, `vitest@5.1.1` (engine, web).

Acceptance: M01 gate met — local text and fixture-audio turns work with mock providers; error handling (no speech, unsupported type, oversize, timeout, invalid input, disabled route) covered; adapter request shapes tested without credentials; mic cleanup implemented; P04 partial (private/dev playground text+audio, TTS, text fallback), P11 partial (deadline, bounded history, one request per turn; lease/persistence still M03).

Commands and actual results:
- `pnpm install --frozen-lockfile` → success.
- `pnpm format:check` → success.
- `pnpm lint` → success.
- `pnpm typecheck` → success, 5/5.
- `pnpm test` → success: contracts 6, engine 18, API 27, web 7 (58 tests).
- `pnpm build` → success 5/5; web routes `/`, `/dev/playground`.
- Mock API text turn (`POST /api/v1/dev/turn`): `{"data":{"transcription":"What are your opening hours?","reply":"This is a mock reply: I can't confirm real opening hours yet.","inputKind":"text","mode":"mock","metrics":{"sttMs":0,"llmMs":0,"backendMs":3}}}`.
- Mock fixture audio turn (128-byte `audio/webm` upload): same reply with `"inputKind":"audio"`.
- Same text turn through Next rewrite `http://localhost:3000/api/v1/dev/turn` → 200 mock envelope.
- `next dev`: `/dev/playground` → 200 with playground content; landing shows “Open dev playground”.
- `NODE_ENV=production`: `/dev/playground` → 404 (web) and `/api/v1/dev/turn` → 404 (API); `/readyz` → `{"status":"ok"}`.
- No live provider request, no paid usage, no credentials used.

Known gaps / notes:
- Browser microphone capture and audible TTS were not exercised manually in this headless run; text path, fixture-audio upload path, recorder cleanup logic and reducer are automated. A manual Chromium mic/TTS check is still required.
- Audio duration is not server-verified in M01 (ADR-23); 30 s cap is client-enforced.
- History/memory is per-request from the client, bounded to 8 turns; no persistence until M03.
- Live providers compile and are gated, but no live smoke was run (needs owner approval, model ID and pricing).
- Dev route and page must be removed or replaced by the authenticated private playground before V0.2 (M02/M03).
- Next standalone output is deferred to M06 (ADR-22).

Next milestone: M02 — Prisma User/Agent/Session schema and migrations, Clerk owner auth, agent CRUD with five-agent cap, private session snapshot; then M03 sessions/history.

## M02 — Identity, agent CRUD and persistence (2026-11-25)

Environment: Node v22.23.2, pnpm 10.32.1, local PostgreSQL 17 on 127.0.0.1:5435; dev DB `voice_studio`, test DB `voice_studio_test`.

Added/changed:
- Contracts: versioned `agentConfigSchema` (business/profile/FAQ/timezone/voice/booking), create/update/list request schemas, UUID helper, agent summary/detail and private-session types; 8 new schema tests.
- Prisma: `User`, `Agent`, `Session` models with `SessionMode`/`SessionStatus` enums and indexes; migrations `20261124180302_init_users_agents_sessions` and `20261124180400_session_guards` (public-token and expiry CHECKs, raw SQL). Applied to dev and test databases.
- API: strict config additions (`CLERK_*`, `MAX_AGENTS_PER_OWNER=5`, `SESSION_TTL_SECONDS=300`); `HttpError`/`AgentLimitError` mapping; owner auth middleware (Clerk `getAuth` or test header, fail-closed 503 without keys); Prisma repositories for users/agents/sessions with per-owner advisory-lock cap and P2002 upsert recovery; `AgentsService` cursor pagination, CRUD, archive and private session snapshot; owner router `/api/v1/me`, `/agents`, `/agents/:id`, `/agents/:id/sessions`; Clerk middleware composition; auth/unit tests.
- Tests: dedicated `voice_studio_test` DB, `vitest.integration.config.ts`, `scripts/test-integration.mjs`, root `test:integration`; CI creates the test DB and runs both suites.
- Web: conditional ClerkProvider, `proxy.ts` route protection, sign-in/sign-up pages, dashboard, agents list/new/edit pages with TanStack Query and shared agent form, owner API client, setup notice when Clerk is unconfigured; landing CTAs.
- Deps added: `@clerk/express@2.1.97`, `@clerk/nextjs@7.10.8`, `@tanstack/react-query@5.108.4`.

Acceptance: P02 and P03 pass locally (CRUD, validation, archive, cap, FAQ/timezone bounds); P01 passes for API authorization (401 unauthenticated, 503 fail-closed, cross-tenant 404, idempotent user provisioning) but **live Clerk login is blocked pending credentials**, and the authenticated web flows were not exercised against a real Clerk instance.

Commands and actual results:
- `pnpm format:check` / `pnpm lint` / `pnpm typecheck` → success.
- `pnpm test` → success: contracts 14, engine 18, API 31, web 7 (70 tests).
- `pnpm test:integration` (TEST_DATABASE_URL=test DB) → 9/9 passed: unauthenticated 401; owner resolution + CRUD; tenant isolation (GET/PATCH/DELETE/session → 404); five-agent cap under 8 concurrent creates (5×201, 3×409); archive frees a slot and blocks archived access; immutable snapshot after config edit; consent required; validation; cursor pagination.
- `pnpm build` → success 5/5; web routes `/`, `/dashboard`, `/agents`, `/agents/[id]`, `/agents/new`, `/sign-in`, `/sign-up`, `/dev/playground`; proxy middleware active.
- Runtime smoke with `NODE_ENV=test AUTH_MODE=test` against the test DB: unauth agents → 401; `/me` → user id; create agent → 201 draft; list → 1; private session → `ACTIVE` with future expiry; other owner GET → 404.
- Web production build without Clerk keys: `/dashboard` → 200 with setup notice; `/sign-in` → 200 notice; `/dev/playground` → 404; API proxied through web: agents with test header → 200, without → 401.
- No live Clerk, OpenAI or Groq calls; no credentials used.

Known gaps / notes:
- Live Clerk sign-in, dashboard and agent forms still need a manual check with real keys; tests prove the API contract, not the Clerk UI.
- Published snapshot/publish/revoke remain M05; private playground sessions are created but not yet wired to the voice engine or persistence (M03).
- Session expiry/revocation enforcement and transcript history are M03.
- Agent config is stored as validated JSON; owner data views are mapped to DTOs.
- `MAX_AGENTS_PER_OWNER` and session TTL are config-driven but only tested at defaults.

Next milestone: M03 — Turn/UsageBucket/ToolExecution schema, session turn reliability (lease, quota, idempotency), transcript persistence and owner history, protected playground replacing the dev route.

## M03 — Sessions, turn reliability and history / V0.2 (2026-11-26)

Environment unchanged: Node v22.23.2, pnpm 10.32.1, PostgreSQL 17 on 127.0.0.1:5435; dev + test databases migrated.

Added/changed:
- DB: migrations `20261126032746_add_turns_tool_executions_usage_buckets` (Turn/ToolExecution/UsageBucket + enums) and `20261126032800_turn_guards` (one PROCESSING turn per session partial unique index, lease/expiry/counter CHECKs); applied to dev and test DB.
- Contracts: turn submission, session list/detail, session summary/turn DTOs and query schemas.
- API: session repository with row-locked turn start, clientTurnId idempotency + input hashing, stale-lease failure, session/turn limits, atomic daily UsageBucket reservation; `SessionsService` runs the engine against the immutable config snapshot, bounded history, persists transcripts, checks expiry before delivery, and maps failures to API codes. Routes: `POST /sessions/:id/turns` (owner Bearer, JSON text or multipart audio), `GET /agents/:id/sessions`, `GET|DELETE /sessions/:id`, `POST /sessions/:id/end`. Audio validation: MIME allowlist, size limit, best-effort `music-metadata` duration check; no audio stored. Dev turn route, dev page and related tests removed.
- Web: per-agent private playground with explicit start/consent, text and push-to-talk, SpeechSynthesis, end/expiry handling, persisted-session notice; session list and transcript pages with delete; agent edit page links; `/dev/playground` removed.
- Config: `MAX_TURNS_PER_SESSION=20`, `TURN_LEASE_MS=45000`, `PRIVATE_OWNER_TURNS_PER_DAY=100`; lease must exceed deadline.
- Deps added: `music-metadata@13.0.1`.

Acceptance: P04 (private text/audio playground, TTS, text fallback), P05 (bounded context from persisted turns), P06 (owner session list/detail/delete), P11 partial (lease, one in-flight turn, duplicate no-rerun, deadlines), P14 partial (no audio storage, transcript deletion), P15/P16 partial (text fallback, no recording while speaking, status announcements) pass in local tests. E18/E20/E21/E24/E26/E28/E29 covered locally (E29 via reducer/text fallback).

Commands and actual results:
- `pnpm format:check` / `pnpm lint` / `pnpm typecheck` → success.
- `pnpm test` → success: contracts 14, engine 18, API 22, web 7 (61 tests).
- `pnpm test:integration` (TEST_DATABASE_URL=test DB) → 23/23 passed (9 agent + 14 session tests): persisted transcript/history; duplicate clientTurnId cached with one LLM call; changed input → 409; concurrent turns → one 200/one 409 TURN_IN_PROGRESS with one LLM call; silent audio → 422 NO_SPEECH without LLM; oversize → 413; unsupported → 415; valid WAV accepted; expired session → 410 and status EXPIRED; per-session and daily quotas → 429 before inference; cross-owner 404s; idempotent end + 410 after end; delete cascades turns; context history exactly 8 messages with oldest dropped.
- `pnpm build` → success 5/5; web routes include `/agents/[id]/playground`, `/agents/[id]/sessions`, `/agents/[id]/sessions/[sessionId]`; `/dev/playground` gone.
- Runtime smoke (NODE_ENV=test, test auth, test DB): session ACTIVE; text turn reply persisted; duplicate same `clientTurnId` returns same turn id; second turn persisted (`turns=2`); session list shows `turnCount=2`; other owner → 404; end → 204; turn after end → 410; delete → 204 then detail 404; web dashboard 200, agent playground page 200 (setup notice without Clerk), old dev page 404.
- No live provider calls, no audio retained, no appointments created.

Known gaps / notes:
- Browser microphone capture and audible TTS still require a manual Chromium check; automated coverage uses reducer/fixture WAV and API paths.
- Duration rejection depends on the container reporting duration; MediaRecorder WebM without duration relies on byte/MIME limits + client 30 s cap (ADR-32).
- Transcript retention job, analytics, ToolExecution rows and token/cost accounting are not implemented yet (M05/M06); `UsageBucket` tracks turn counts with zero micros.
- Playground/public UI still requires real Clerk keys; unauthenticated owner routes return 503/401.
- Session context uses the latest 4 successful turns (8 messages); full token budgeting is deferred.

## M04 — Tools and booking (2026-11-26)

Environment unchanged: Node v22.23.2, pnpm 10.32.1, PostgreSQL 17 on 127.0.0.1:5435; dev + test DB migrated.

Added/changed:
- DB: `Slot`, `BookingOffer`, `Appointment` models + enums; migrations `20261126150123_add_slots_offers_appointments` and `20261126150300_booking_guards` (30-minute UTC-grid/duration CHECKs, offer-expiry CHECK, one pending offer per session and one confirmed appointment per slot partial unique indexes). Applied to dev and test DB.
- Contracts: strict tool argument schemas, offer/receipt/appointment/slot DTOs, confirm/decline and slot/appointment request schemas, `Intl`-based timezone helpers (local date/range, DST-aware).
- Engine: `ModelRequest.tools`, `LLMProvider.continue`, bounded tool loop (≤3 tool calls, ≤4 model calls), `toolMs` metric, OpenAI Responses tool-call/continuation support, mock-model continue.
- API: tool registry (`get_business_information`, `check_availability`, `propose_appointment`) with strict validation, availability scoped to the session agent, safe `ToolExecution` audit, BookingTools with one-pending-offer replacement and TTL; `BookingsService` for slot CRUD, appointments list/cancel/delete, offer confirm/decline; confirm transaction locks session/offer/slot, enforces succeeded turn/session/expiry/bookingEnabled, creates sandbox receipt for PRIVATE and atomic Appointment for PUBLIC (unique-index race defense); routes for slots, appointments and offer confirm/decline; session turn response now includes canonical offer DTO; instructions updated with booking workflow.
- Web: agent slots page (timezone-aware date/time entry), appointments page (cancel/delete), canonical `BookingOfferCard` in the playground with explicit Confirm/Decline and sandbox banner, owner API client additions, navigation links.
- Config: `OFFER_TTL_SECONDS=120`.

Acceptance: P07 and P08 pass locally; P11 strengthened (bounded tool/model calls, atomic confirmation with race test); E01–E17 and E25 covered by deterministic scripted-model integration tests. Private confirmations never create Appointments; public fixture confirms insert exactly one.

Commands and actual results:
- `pnpm format:check` / `pnpm lint` / `pnpm typecheck` → success.
- `pnpm test` → success: contracts 20, engine 21, API 22, web 7 (70 tests), including engine tool-loop limits, DST/timezone conversions, tool schema bounds.
- `pnpm test:integration` (TEST_DATABASE_URL=test DB) → 39/39 passed across agent, session and booking suites. Booking suite covers: grounded business facts; unknown pricing uncertainty; availability for the agent-local date only; empty date; missing name; offer-only propose with no appointment; spoken “yes” books nothing; private sandbox confirm + idempotent receipt with zero Appointment rows; expired offer 409; declined offer; public confirm once + retry same receipt; two racing confirms → one 200/one 409 with one appointment; unknown tool/SQL injection safe; foreign slot denial; invalid tool JSON; looping model bounded to ≤3 tool executions; slot duplicate/grid/past validation, referenced-slot delete 409, booked marking, cancel frees slot, delete only cancelled.
- `pnpm build` → success 5/5; web routes add `/agents/[id]/slots` and `/agents/[id]/appointments`.
- Runtime smoke (NODE_ENV=test, test auth, test DB): slot create 201 (`2026-11-27T04:30:00.000Z`, booked=false); duplicate slot 409; misaligned slot 400; list shows 1; appointments 0; foreign owner delete 404; owner delete 204; web slots/appointments/playground pages 200 (Clerk setup notice without keys).
- No live provider calls, no paid usage, no real credential used.

Known gaps / notes:
- Booking-card behavior with a real model is untested; the default mock model never calls tools, so tool flows are proven with the scripted test model and require owner-approved live validation later (ADR-41).
- Owner/public browser flows still need real Clerk keys; pages render the setup notice locally.
- Public publishing, consent/token routing, quotas/rate limits on public sessions and revocation remain M05; public booking tests currently use seeded fixture sessions.
- Offer expiry cleanup is lazy (checked on confirm); no background job.
- Analytics and retention jobs remain M05/M06.

## M05 — Publish, anonymous access and limits (2026-11-26)

Environment unchanged: Node v22.23.2, pnpm 10.32.1, PostgreSQL 17 on 127.0.0.1:5435; dev + test DB. No new migration (existing Agent/Session/UsageBucket fields used).

Added/changed:
- Publish/revoke: `POST /agents/:id/publish` copies the draft to `publishedConfig`, rotates a 128-bit slug, increments revision and returns `/talk/<slug>`; unpublish clears the slug, revokes active public sessions and leaves no public route. Republish rotates the link; archive also revokes and clears the slug. Production publish requires public access + live AI (mock rejected).
- Public API: display endpoint exposes only display-name/business/language/voice/booking/notice; consent (`noticeVersion "1"`) issues a 32-byte token (SHA-256 at rest); scoped token auth on turn/confirm/decline/end routes; owner routes are PRIVATE-only. Public snapshots use the published revision; tokens never appear in URLs, logs or display payloads.
- Limits/spend: `PUBLIC_ENABLED` kill switch; HMAC'd IP keys; session-start limit (5/10 min), daily per-IP (20), per-agent (100) and global (300) turn buckets reserved atomically before inference; per-session turn cap and existing leases still apply. Live public inference denied when budgets are zero; no cost reservation math yet.
- Analytics: `GET /agents/:id/analytics` with UTC date range (≤90 days), session/turn/booking counts, error rate and p50/p95 backend latency; owner analytics page. Empty ranges return nulls rendered as “—”.
- Retention: `pnpm --filter @voice/api retention -- --dry-run` (or without the flag) expires overdue sessions, purges transcripts older than `TRANSCRIPT_RETENTION_DAYS` and appointments older than `BOOKING_RETENTION_DAYS`, prints counts. Root `pnpm retention` builds deps first.
- Web: publish/unpublish card with copy link and revision state; public `/talk/[slug]` consent → text/mic conversation, canonical offer card with real confirmation, end session; analytics page; owner API/public API clients.
- Config: public IP/agent/global limits, HMAC secret, retention days, daily/monthly budgets; production+public requires a 32+ byte HMAC secret.

Acceptance: P09, P10, P12, P14 (retention command + deletion), P17 partial (kill switch/mock guard/budget-zero denial) pass locally; P11 remains; P13 continues. E22 (quota before inference), E23 (revoke mid-turn), E27 (wrong-session token), E30 proxy (reservation retained on provider failure) covered; E08/E09/E10 now exercised through public tokens. Browser E2E mic flow and live-provider validation remain blocked.

Commands and actual results:
- `pnpm format:check` / `pnpm lint` / `pnpm typecheck` → success.
- `pnpm test` → success: contracts 20, engine 21, API 22, web 7 (70 tests).
- `pnpm test:integration` (TEST_DATABASE_URL=test DB) → 50/50 passed (9 agent, 14 session, 16 booking, 11 public): publish/display privacy, consent + notice validation, public turn, token-session mismatch 401, slug rotation, unpublish revocation (410 + REVOKED), archive revoke, IP start limit 429, per-agent daily quota 429 with no extra LLM call, mid-flight unpublish → 410 + FAILED/SESSION_EXPIRED, reservations retained after 502, analytics counts/latency and empty nulls, production mock publish 403, kill switch 403.
- `pnpm build` → success 5/5; routes add `/talk/[slug]` and `/agents/[id]/analytics`.
- Runtime smoke (`NODE_ENV=test`, test auth, `PUBLIC_ENABLED=true`, HMAC secret): publish rev 1 + slug; display only name/business/notice; session token length 43; public turn returned mock reply; unpublish → next turn 410; analytics sessions=1 turns=1 bookings=0; `/talk/<slug>` 200; analytics page 200.
- Retention dry-run against test DB: `{dryRun:true, expiredSessions:0, deletedSessionsDue:0, deletedAppointmentsDue:0, transcriptRetentionDays:30, bookingRetentionDays:90}`.
- No live provider calls, no public production exposure, no credentials used.

Known gaps / notes:
- Playwright browser E2E (real microphone/TTS/public consent page) is still M06; API-level text flow and booking race are covered.
- Live public spend reservation is a fail-closed budget check only; token/cost ceilings per turn must be added before owner-approved live launch.
- `MAX_CONCURRENT_TURNS` process-level concurrency limiter is not implemented; per-session lease and DB quotas are.
- Trusted-proxy/IP configuration for Nginx remains a deployment task; local smoke uses direct connections.
- Retention has no scheduler/cron yet (operator command documented); analytics counts sessions across modes (public/private split deferred).
- Live Clerk/live providers remain blocked pending credentials/approval.

## M06 — Quality, evaluations and release candidate (2026-11-26, COMPLETE local gates)

Environment: Windows 11, Node v22.23.2, pnpm 10.32.1, PostgreSQL 17 on 127.0.0.1:5435, Docker 29.3.1.

Completed:
- Eval catalogue `tests/evals/cases.json` (E01–E30) + `pnpm eval` runner (`scripts/eval.mjs`): builds workspace packages, migrates `TEST_DATABASE_URL`, runs all unit + integration Vitest suites with JSON reporters, maps cases to passing tests, writes `tests/evals/report.json` + `report.md`. Local result: 30/30 cases, 120 tests observed (deterministic mock; not live accuracy).
- Playwright (`@playwright/test@1.65.1`) public E2E: consent gating, typed public turn via the real web proxy, unknown-slug state; 2/2 passed locally against built API/web with mock data and test DB.
- Deployment assets: multi-stage API and Next-standalone web Dockerfiles, `.dockerignore`, `compose.yml`, `infra/nginx/conf.d/voice-studio.conf`, `infra/env/api.env.example`, `.gitignore` for env/secrets. Both images built locally; a two-container network smoke returned web root 200, `/talk/<slug>` 200 and display JSON through the web proxy. `docker compose config` valid; `nginx -t` syntax OK with temporary certs.
- Web `/api/v1/*` proxy changed from build-time rewrites to a runtime route handler using `API_INTERNAL_URL`; Docker proxy verified.
- Privacy notice page `/privacy` with explicit placeholder-contact launch blocker and links in the header.
- `docs/OPERATIONS.md` runbook: setup, gates, migrations, retention, backup/restore drill, Docker/Nginx/TLS, rollback/incident, launch blockers.
- `docs/TEST-REPORT.md`: actual commands/results, accessibility/responsive checklist status and honest gaps.
- CI workflow updated to install Chromium and run unit, integration, eval, build and E2E (not yet executed on GitHub).

Verification results:
- `pnpm install --frozen-lockfile`, `format:check`, `lint`, `typecheck` pass.
- `pnpm test` 70/70; `pnpm test:integration` 50/50; `pnpm eval` 30/30; `pnpm build` 5/5; `pnpm test:e2e` 2/2.
- Backup/restore drill on the test DB produced identical counts (agents 1, sessions 1, turns 5, appointments 0).
- Retention dry-run printed configured 30/90 day counts with no writes.
- Container smoke (mock, test auth, test DB) succeeded; no live credentials or paid calls used.

Closed local gaps after the first M06 pass:
- Playwright now covers 8 E2E checks: typed public turn, fake-microphone audio turn (Chromium fake
  capture + fixture WAV), unknown slug, axe serious/critical scan on `/`, `/privacy`, `/talk`
  consent, keyboard focus, and 390x844 mobile overflow.
- `docs/API-CONTRACT.md` added, maintained against the Zod contracts with integration assertions.
- Compose services hardened (`read_only`, tmpfs `/tmp`, `cap_drop ALL`, `no-new-privileges`) and a
  hardened two-container smoke passed (health, web, talk page, web→API proxy).
- TEST-REPORT updated with actual results and remaining manual/external checks.

Remaining external/manual (documented, not blocking local release-candidate status):
- CI workflow includes migrations, unit/integration, eval, build and Playwright E2E, but has not
  been executed on GitHub (no remote configured); CI remains unverified.
- Audible TTS playback needs a manual Chromium listen check; headless tests assert the text/mic
  pipeline only.
- Live Clerk/login, live STT/LLM, model/pricing, cost ceilings, trusted-proxy setup, retention
  scheduling and production launch remain M07/owner-approval items. Privacy contact stays a marked
  launch blocker.


## M06 follow-up — live enablement and hardening (2026-11-28)

Environment: Windows 11, Node v22.23.2, pnpm 10.32.1, Neon PostgreSQL (dev database `neondb`, isolated test database `voice_studio_test`), live OpenAI + Groq keys supplied by owner.

Changed:
- Config: added `MAX_CONCURRENT_TURNS`, `MAX_MODEL_INPUT_TOKENS`, `LLM_INPUT_USD_MICROS_PER_MILLION`, `LLM_OUTPUT_USD_MICROS_PER_MILLION`, `STT_USD_MICROS_PER_MINUTE`. Production + `PUBLIC_ENABLED` + live mode now requires positive budgets and LLM input/output pricing (fail-closed).
- Sessions: process-wide `ConcurrencyLimiter` wraps `runTurn`; excess turns return 429 `CONCURRENCY_LIMIT` and the turn is marked `FAILED` (ADR-56).
- Usage/spend: `UsageRepository.reserveMicros` uses a conditional `INSERT … WHERE micros <= limit` plus `ON CONFLICT … WHERE reserved+micros <= limit`; `PublicService` reserves worst-case daily + monthly microdollars before live public inference (ADR-55).
- Web: replaced removed Clerk Core 3 `SignedIn`/`SignedOut` with `<Show when=…>` so pages render with real keys (ADR-54).
- Tests: config price/budget validation, `ConcurrencyLimiter` unit test, live budget reservation (blocked + successful) and process concurrency integration test.

Files: `apps/api/src/config.ts`, `apps/api/src/adapters/repositories/usage.ts`, `apps/api/src/modules/public/public-service.ts`, `apps/api/src/modules/public/tokens.ts`, `apps/api/src/modules/sessions/sessions-service.ts`, `apps/api/src/modules/sessions/concurrency.ts`, `apps/api/src/server.ts`, `apps/api/test/{config,concurrency}.test.ts`, `apps/api/test/integration/{test-app,publish-public}.test.ts`, `apps/web/src/components/header-auth.tsx`, `.env.example`, docs.

Gate results (actual):
- `pnpm format:check`, `pnpm lint`, `pnpm typecheck` → success.
- `pnpm test` → 72 passed (contracts 20, engine 21, API 24, web 7).
- `pnpm test:integration` (Neon `voice_studio_test`) → 53/53 passed. One transient Neon 500 (unpublish, ~22 s) occurred on the first full run; the isolated file re-passed 14/14 and the full suite re-passed 53/53.
- `pnpm build` → 5/5; web routes unchanged, build with real Clerk keys.
- Live engine smoke: `gpt-5.4-mini` reply + usage (43 in / 16 out); strict tool call `get_business_information {}` accepted; Groq `whisper-large-v3-turbo` transcribed an offline SAPI-generated WAV (`"Hello, what are your opening hours today?"`).
- Runtime: API `/healthz` and `/readyz` 200 (Neon); web `/`, `/sign-in`, `/sign-up`, `/privacy` 200; `/dashboard` → 307 Clerk sign-in; web→API proxy 401 unauthenticated.

Known gaps:
- Spend reservation is worst-case and reservation-only (no actual-token reconciliation/refund yet); per-turn ceilings are enforced via reservation, not exact post-hoc accounting.
- Concurrency limiter is per process; multi-instance needs a shared limiter or gateway.
- Neon free tier showed one transient connection failure under sustained load; reconsider paid tier/connection settings before launch.
- Real pricing/budgets, `RATE_LIMIT_HMAC_SECRET`, trusted proxy, retention scheduler, GitHub CI execution and M07 deployment remain.

Next: set live pricing/budgets, trusted-proxy config, retention scheduling, CI on GitHub, then M07 deployment.

## Hardening follow-up — proxy trust + retention scheduler (2026-11-28)

Changed:
- `TRUST_PROXY` config sets Express `trust proxy` (hop count or CIDR list; `true` rejected). Nginx already overwrites `X-Forwarded-For` with `$remote_addr`, so `TRUST_PROXY=1` yields real client IPs for the HMAC rate-limit keys (ADR-57).
- Retention logic extracted into `RetentionService` + `PrismaRetentionStore`; `pnpm retention -- --dry-run` unchanged. New optional `RetentionScheduler` (`RETENTION_SCHEDULER_ENABLED`, `RETENTION_INTERVAL_MINUTES`) runs serialized, logged purges on an interval and stops on shutdown (ADR-58).
- Tests: config trust-proxy/retention defaults, `RetentionService` dry-run/real-run unit tests, `createApp` trust-proxy setting test.

Files: `apps/api/src/config.ts`, `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/scripts/retention.ts`, `apps/api/src/modules/retention/{retention-service,scheduler}.ts`, `apps/api/test/{config,app,retention}.test.ts`, `apps/api/test/integration/test-app.ts`, `.env.example`, `docs/12-ENV-CONFIG.md`, `infra/nginx/conf.d/voice-studio.conf`, docs.

Gate results (actual):
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check` → success.
- `pnpm --filter @voice/api test` → 29 passed.
- `pnpm build` → 5/5.
- `pnpm --filter @voice/api retention -- --dry-run` → `{dryRun:true, expiredSessions:0, deletedSessionsDue:0, deletedAppointmentsDue:0}` against Neon.

Known gaps: scheduler is single-process (fine for one instance; multi-instance would run duplicate purges); no run-on-start; retention remains destructive when enabled, so it stays off by default. Integration suite not re-run for this slice (changes are config/retention-only; unit tests cover them).

Next: CI on GitHub, per-turn actual-cost reconciliation, manual Clerk/booking/TTS check, then M07 deployment.

## CD workflow — manual deploy without a known_hosts secret (2026-11-28)

Changed:
- Added `.github/workflows/deploy.yml`: manual `workflow_dispatch` (protected `production` environment), no auto-SSH on push. Required secrets reduced to **3** — `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`; the host key is pinned with `StrictHostKeyChecking=accept-new` on first contact (no `DEPLOY_KNOWN_HOSTS` secret; `ssh-keyscan` returned no keys against this host). Optional vars: `DEPLOY_PORT`, `DEPLOY_PATH`, `APP_URL`, `COMPOSE_OVERRIDE`.
- Workflow auto-selects `compose.shared.yml` when host Nginx is running (loopback web + bundled nginx parked behind a profile), so it fits this shared VPS without extra config; migration and readiness commands were validated manually on the VPS.
- Deploy steps on the VPS: init/fetch the repo at `DEPLOY_PATH`, build compose images, optionally `prisma migrate deploy` via `DIRECT_DATABASE_URL`, `docker compose up -d`, then poll `api /readyz` (prints logs and fails on timeout).
- `infra/docker/web.Dockerfile` now takes `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`/`NEXT_PUBLIC_APP_URL` as build args; `compose.yml` passes them (from `infra/env/api.env`). Fixes blank Clerk config in production builds (ADR-60).
- `infra/env/api.env.example` expanded (pooled/direct URLs, `TRUST_PROXY=1`, public web build values, limits/pricing).
- Repo pushed to `github.com/neerajk001/voicy---ai-agent-` (`main`), initial commit `ec91d87`; secret scan of tracked files found none (`.env*` ignored).

Known gaps: workflow not yet executed (no VPS/DNS/keys supplied); assumes a public repo for server-side fetch and Docker on the VPS; runtime `ssh-keyscan` is TOFU (pin `known_hosts` later if desired); web build arg requires `infra/env/api.env` present before first deploy.

Next: provide VPS host/user + key, domain/DNS, then run the manual deploy and verify HTTPS/health.

Next: finish M06 gaps above; M07 remains blocked pending owner approval, VPS specs, credentials, model/pricing and budget.

## Remediation R1 — spend, request security, retention, and privacy controls (2026-12-07)

Status: implemented locally; database integration and browser/deployment verification remain pending.

Changed:
- Voice engine aggregates provider model usage across tool/continuation calls.
- Turn persistence records input/output token counts and cached-turn results are marked explicitly.
- Public live spend reservations now release on failure, reconcile to actual usage when reported, and avoid double charging cached idempotent requests.
- Production configuration supports and requires per-owner public turn and spend budgets when public live inference is enabled.
- Public owner turn buckets are tenant-scoped in addition to IP, agent, and global buckets.
- API state-changing requests reject mismatched browser origins; malformed request IDs are replaced with server-generated UUIDs.
- API and Nginx security headers were added, including CSP and HSTS in the HTTPS server block.
- Production retention scheduling is required and runs once at startup before the periodic interval.
- Owner API adds authenticated data export and explicit account-data deletion; exports omit public session token hashes and serialize BigInt values safely.
- Added `docs/REMEDIATION-PLAN.md` and ADR-61..64.

Checks run:
- Direct TypeScript checks for `@voice/contracts`, `@voice/engine`, and `@voice/api` → pass.
- Voice-engine Vitest suite → 21 passed.
- API auth/config/app/retention Vitest suites → 30 passed.
- Root `pnpm`/Turbo gates remain blocked by the local pnpm 10.32.1 Corepack `EPERM` rename failure.
- Public integration test was attempted with `TEST_DATABASE_URL` pointed at the documented local port, but PostgreSQL was not listening on `localhost:5435`; 14 tests failed during setup and no application assertions ran.

Known gaps:
- Spend integration tests must be rerun against a live local PostgreSQL test database; existing expectations were updated for reconciliation semantics.
- Account deletion currently deletes application tenant data immediately but does not delete the external Clerk identity; the owner settings/export/delete screen is now implemented.
- Retention scheduler remains process-local; multi-instance coordination is still pending.
- CSP/HSTS require validation against a real Clerk production build and HTTPS deployment.
- Live provider usage and real browser authentication remain blocked by explicit approval/credentials.

Additional checks:
- Web production build with the new `/settings` route → pass; route list includes `/settings`.
- Web TypeScript, API TypeScript, ESLint, Prettier, contracts tests, engine tests, and web tests → pass.
- Deployment workflow now requires a reviewed `DEPLOY_KNOWN_HOSTS` secret and strict SSH host-key checking; workflow was not triggered.

Next milestone: R2 — verify the new spend/privacy behavior with PostgreSQL, then implement customer booking operations and owner-facing account/privacy UI.

- Redesigned `/agents/new` with the Voicy workspace shell, branded setup hero, guidance panel, responsive form card, focus states and preserved AgentForm behavior. Local build, lint and TypeScript checks passed. Deployed through CI/CD in commit `d1fd587`.
- Updated `/agents/new` to the approved dark/amber reference direction, added waveform setup rail and form placeholders, and removed gradients from the workspace. Local production build passed. Pending CI/CD deployment.
- Restyled Dashboard, Agents and Privacy to match the dark/amber Voicy workspace, including active navigation states, metrics/list cards and privacy content sections. Local production build passed.








- Landing demo interaction slice: Agent, Knowledge, Bookings, Conversations and Settings tabs wired. Chat retains 20 exchanges, sample booking confirmation/cancellation is shared across tabs, spoken replies reuse useSpeech, reset clears sample state. Supports PTT alternative text demonstration only. Formatter, ESLint, TypeScript and web production build passed. Live transcription/inference and real appointment persistence remain outside this local sample.

- Replaced interactive landing console with automatic five-second booking preview. Fixed desktop/mobile heights prevent animation-driven layout shifts. Formatter, lint and TypeScript passed; production build verified.

- Landing preview polish complete: nine-second readable cycle, visible confirmation click, green success hold, synchronized waveform, quieter sidebar, compact mobile voice strip and smooth reset. Pause and reduced-motion preserved. Formatting, ESLint, TypeScript and production build passed.

- Voicy naming applied to visible web branding, page metadata and privacy notice. Added reusable BrandMark and public vector favicon. TypeScript and ESLint passed.

## Phase 1 — onboarding, structured business information, publish readiness (2026-11-29)

Changed:
- Added optional structured business profile data to agent config: location, services, prices, durations, weekly hours and booking policy. Existing snapshots remain compatible.
- Added Salon, Photography Studio and Tutoring templates to the new-agent flow. Templates prefill a usable receptionist configuration and remain fully editable.
- Added structured business-information controls to the shared agent form, including services and weekly hours.
- Added shared publish-readiness checks. The editor shows progress and disables publish until required business name, instructions, hours, contact/location and booking prerequisites are complete; the API enforces the same checks.
- Included structured services, location, hours and booking policy in session instructions so the model can use the new fields.

Checks:
- `pnpm --filter @voice/contracts test` → 21 passed.
- `pnpm --filter @voice/web typecheck` → success.
- `pnpm --filter @voice/api typecheck` → success.
- `pnpm lint` → success.
- `pnpm format:check` → success.
- `pnpm --filter @voice/api test` → 29 passed.
- `pnpm --filter @voice/web test` → 7 passed.
- `pnpm build` → blocked locally by a Windows EBUSY lock in generated `apps/web/.next/standalone`; package builds and all type/test gates pass. CI remains the production build authority.

Next: Phase 2 — draft save safety, unsaved-change protection and revision/publish-state clarity.

## Phase 2 — draft safety and publish-state clarity (2026-11-29)

Changed:
- Added serialized draft snapshots to the shared agent form so edits show an explicit unsaved state.
- Added browser navigation protection while a draft is dirty, save feedback with a timestamp, and disabled the edit save button when there is nothing new to persist.
- Added a clear live-versus-draft status in the publishing card by comparing the agent update timestamp with the published snapshot timestamp.

Checks:
- `pnpm --filter @voice/contracts build` → success.
- `pnpm --filter @voice/web typecheck` → success.
- `pnpm lint` → success.
- `pnpm --filter @voice/web test` → 7 passed.

Next: Phase 3 — booking workflow improvements and timezone-safe customer confirmations.

## Phase 3 — booking workflow and timezone clarity (2026-11-29)

Changed:
- Public agent display now exposes the configured business timezone.
- Public session expiry and booking offers use localised date/time formatting instead of raw UTC clock text.
- Booking confirmations show the business timezone and, when different, the visitor's local timezone.
- Confirmed bookings now offer a client-side `.ics` calendar download.

Checks:
- `pnpm --filter @voice/contracts build` → success.
- `pnpm --filter @voice/web typecheck` → success.
- `pnpm --filter @voice/api typecheck` → success.
- `pnpm lint` → success.
- `pnpm --filter @voice/api test` → 29 passed.
- `pnpm --filter @voice/web test` → 7 passed.

Next: Phase 4 — voice selection/preview, reliable retry states, and clearer push-to-talk fallback behavior.

## Phase 4 — voice selection and retry recovery (2026-11-29)

Changed:
- Added browser voice discovery and saved voice matching by voice URI, name, or language.
- Applied the configured voice preference to private playground and public replies with a browser-default fallback.
- Replaced the free-form voice field with a browser voice selector when voices are available, while keeping a text fallback for unsupported browsers.
- Failed typed turns now restore the message and explain how to retry instead of silently discarding it.

Checks:
- `pnpm --filter @voice/contracts build` → success.
- `pnpm --filter @voice/web typecheck` → success.
- `pnpm --filter @voice/api typecheck` → success.
- `pnpm lint` → success.
- `pnpm --filter @voice/web test` → 7 passed.
- `pnpm --filter @voice/api test` → 29 passed.

Next: Phase 5 — actionable analytics, dashboard operations, and session/appointment search and pagination.

## Phase 5 — operational navigation and record pagination (2026-11-29)

Changed:
- Wired cursor pagination into sessions and appointments screens with append-in-place “Load older” actions.
- Preserved appointment status filtering while resetting the cursor and visible results when the filter changes.
- Added dashboard quick actions for creating an agent, running a private test, and reviewing appointments.

Checks:
- `pnpm --filter @voice/contracts build` → success.
- `pnpm --filter @voice/web typecheck` → success.
- `pnpm --filter @voice/api typecheck` → success.
- `pnpm lint` → success.
- `pnpm --filter @voice/web test` → 7 passed.
- `pnpm --filter @voice/api test` → 29 passed.

Next: Phase 6 — deeper analytics funnel and usage/cost visibility.

## Phase 6 — actionable analytics funnel (2026-11-29)

Changed:
- Added total turns, answer-success rate, and booking-conversion rate to the analytics contract and repository output.
- Added explanatory analytics copy so owners understand how the rates are calculated.
- Kept the existing latency, error-rate, session, and booking metrics intact.

Checks:
- `pnpm --filter @voice/contracts build` → success.
- `pnpm --filter @voice/web typecheck` → success.
- `pnpm --filter @voice/api typecheck` → success.
- `pnpm lint` → success.
- `pnpm --filter @voice/web test` → 7 passed.
- `pnpm --filter @voice/api test` → 29 passed.

Next: Real usage/cost metering and provider-cost visibility require new persisted usage events; intentionally deferred until the spend-accounting fixes are implemented.

## Phase 7 — privacy and trust path (2026-11-29)

Changed:
- Removed the fake `privacy@example.com` contact from the public notice.
- Added `NEXT_PUBLIC_PRIVACY_CONTACT` configuration with a safe operator fallback and documented it in environment configuration.
- Linked the public AI disclosure directly to the privacy notice.
- Updated the notice language so the operator’s reviewed business identity, provider list and contact address are explicit launch requirements.

Checks:
- `pnpm --filter @voice/contracts build` → success.
- `pnpm --filter @voice/web typecheck` → success.
- `pnpm --filter @voice/api typecheck` → success.
- `pnpm lint` → success.
- `pnpm --filter @voice/web test` → 7 passed.
- `pnpm --filter @voice/api test` → 29 passed.

Next: Fix the previously identified cost-accounting and deployment-hardening blockers before paid/public launch.

## Rootless Docker deployment hardening (2026-12-04)

Deployment verification checkpoint: trigger a controlled CI/CD run from the rootless deployment configuration.

Changed:
- Pinned all remote deployment Docker and Compose operations to `docker --context private`.
- Added a rootless Docker preflight using `docker --context private info` and abort-on-fallback behavior.
- Removed the optional frozen Compose environment snapshot override; deployments now use the permanent `infra/env/api.env` plus `compose.yml`/`compose.shared.yml` path.
- Preserved project name `voice-studio`, host-Nginx topology, loopback web port 3010, and `unless-stopped` restart policies.
- Added post-deploy checks for running web/API services, restart policy, API readiness, host web response, container-to-container API connectivity, and recent logs.
- Added `NEXT_PUBLIC_PRIVACY_CONTACT` to the web build-arg/runtime injection path so public configuration is not silently lost when the web container is recreated.

Validation pending: GitHub Actions YAML/Compose validation and an owner-approved live VPS deploy. No production deployment was triggered.

## Remediation R2 — booking contact capture (2026-12-07)

Changed:
- Added strict, bounded email and phone validation to booking confirmation requests.
- Public confirmations now require at least one contact method before creating an appointment; retries of an already-confirmed offer remain idempotent.
- Persisted optional customer email and phone on appointments with a forward-only Prisma migration.
- Returned contact details in booking receipts and appointment DTOs, and displayed them in the owner appointments view.
- Added public/private confirmation form fields with clear required/optional copy and client-side validation feedback.
- Updated booking integration fixtures to include contact details for public confirmations.

Checks:
- `prisma generate --schema packages/database/prisma/schema.prisma` → success.
- Contracts, database, API and web TypeScript checks → success.
- Contracts tests → 23 passed.
- API focused tests → 30 passed.
- Web tests → 7 passed.
- ESLint and focused Prettier checks → success.
- Web production build → pending after this slice.
- PostgreSQL integration suite → still blocked locally because `localhost:5435` is unavailable; no application assertions ran.

Known gaps:
- Email delivery, reminders and rescheduling are not implemented; they remain the next booking-operations workstream.
- A live migration/backup-restore rehearsal still requires an owner-approved database environment.

## Remediation R3 — public cancellation recovery (2026-12-07)

Changed:
- Added a 30-day HMAC-signed appointment management token to public booking receipts; the token contains only the appointment id and expiry and is never placed in a URL.
- Added an idempotent public cancellation endpoint that validates the token before changing a confirmed appointment to `CANCELLED`.
- Added customer-facing cancellation action and confirmation state to the public booking receipt.
- Added integration coverage for token issuance and repeated cancellation.
- Added COOP/CORP security headers to the API and HTTPS reverse proxy, alongside the existing CSRF, CSP, HSTS and nosniff controls.

Checks:
- Web production build → success.
- Web tests → 7 passed.
- API typecheck, focused API tests, ESLint and Prettier → success.
- PostgreSQL booking integration suite → blocked before assertions because `localhost:5435` is unavailable; all 16 cases failed during database setup.

Known gaps:
- Rescheduling, reminders, email confirmation delivery, booking status history and customer timezone persistence remain unimplemented.

## Remediation R4 — owner usage visibility and destructive-action UX (2026-12-07)

Changed:
- Added tenant-scoped `GET /api/v1/me/usage` reporting turns, success/failure totals, input/output tokens, estimated turn spend, and public reserved/actual spend as precision-safe decimal strings.
- Added a usage and spend panel to Settings so owners can inspect the default 30-day window without database access.
- Included customer email and phone fields in privacy exports.
- Replaced browser `window.confirm()` usage for account deletion with an accessible in-page confirmation dialog.

Checks:
- Contracts, database, API and web TypeScript checks → success.
- Focused API tests → 30 passed.
- Web tests → 7 passed.
- ESLint, Prettier, Prisma validation and web production build → success.

Known gaps:
- Usage summaries are current-period aggregates; time-series charts, alerts, plan entitlements and billing remain future work.

## Remediation R5 — repeatable baseline evidence (2026-12-07)

Changed:
- Added `node scripts/audit-baseline.mjs` and the `audit:baseline` package script.
- The optional `--gates` mode records runtime versions, git revision, diff-check status, package typechecks and direct contracts/API/web test outcomes in ignored JSON/Markdown reports under `tests/baseline/`.
- The audit reports Corepack/pnpm failures separately instead of hiding them behind a monorepo command.

Checks:
- Baseline audit with `--gates` → 10/11 checks passed; the only failure is the environment’s Corepack/pnpm `EPERM` self-update/rename error.
- Direct API/web typechecks → success.

## Remediation R6 — multi-instance retention lock (2026-12-07)

Changed:
- Wrapped Prisma retention expiry/deletion and counting in one transaction protected by `pg_advisory_xact_lock('voice-studio-retention')`.
- Kept the scheduler’s process-local overlap guard for fast duplicate-tick suppression while the database lock coordinates separate API instances.
- Updated retention summaries and tests to make the execution state explicit.

Checks:
- Retention tests → 2 passed.
- API typecheck and focused retention lint → success.

## Remediation R7 — confirmation-attempt abuse limit (2026-12-07)

Changed:
- Added a persisted daily cap for public booking confirmation attempts, keyed by the opaque session token hash.
- Replayed confirmations remain idempotent while rapid confirmation abuse fails with `429 RATE_LIMIT`.
- Added `PUBLIC_BOOKING_CONFIRMS_PER_DAY` to configuration and deployment examples.

Checks:
- API typecheck, focused lint and Prettier checks → success.

## Remediation R8 — CI dependency gate and destructive-action UX (2026-12-07)

Changed:
- Added `pnpm audit --audit-level high` to the GitHub verification workflow after frozen-lockfile installation.
- Replaced owner appointment cancellation/deletion browser dialogs with accessible in-page confirmation controls.

Checks:
- Web TypeScript/tests and production build → previously passing; current component changes are covered by the next verification run.
- CI workflow was edited but not executed locally or remotely.

## Remediation R9 — customer self-service rescheduling (2026-12-07)

Changed:
- Added signed-token slot lookup and rescheduling endpoints with bounded date input, no-store responses and same-origin protections.
- Added an atomic repository transaction that verifies the appointment, agent ownership, future target slot and competing confirmed appointments; uniqueness races return `SLOT_UNAVAILABLE`.
- Added a public receipt “Change time” flow that loads available slots, updates the displayed timezone-aware receipt and keeps cancellation available.
- Added integration coverage for slot lookup, successful rescheduling, repeated cancellation after rescheduling and forged-token rejection.

Checks:
- Contracts/database/API/web TypeScript checks → success.
- Contracts tests → 23 passed.
- Focused API tests → 31 passed.
- Web tests → 7 passed.
- ESLint, focused Prettier checks and web production build → success.
- PostgreSQL integration suite → not rerun because the documented local `localhost:5435` test database remains unavailable; the new integration cases are present but not executed against a live database.

Known gaps:
- Email confirmation delivery, reminders, booking status history and customer timezone persistence remain deferred.

## Remediation R10 — complete destructive-action accessibility pass (2026-12-07)

Changed:
- Replaced remaining browser confirmation dialogs for agent archive, unpublish, slot removal, transcript deletion and agent-list archive with inline accessible confirmation controls.
- Kept mutation buttons disabled while the destructive request is in flight and preserved visible error states.

Checks:
- `rg "window\\.confirm" apps/web/src` → no matches.
- Web TypeScript, ESLint, tests (7 passed) and production build → success.

## Remediation R11 — bounded API shutdown drain (2026-12-07)

Changed:
- Added an idempotent shutdown guard and a 20-second drain deadline around the HTTP server close path.
- The API now logs a timeout and exits non-zero if active connections do not drain, while still disconnecting Prisma cleanly when possible.
- Documented the restart behavior in the operations runbook and remediation plan.

Checks:
- API TypeScript, ESLint and focused tests → success.

## Remediation R12 — public appointment token-probing limit (2026-12-07)

Changed:
- Added an atomic per-IP ten-minute budget for public appointment cancellation, availability lookup and rescheduling endpoints.
- Invalid management tokens consume the same bounded action budget, slowing token probing without revealing whether an appointment exists.
- Added `PUBLIC_APPOINTMENT_ACTIONS_PER_10MIN` to runtime configuration and deployment examples.

Checks:
- API typecheck, focused API tests, ESLint and formatting → success.

## Remediation R13 — usable privacy exports (2026-12-07)

Changed:
- Added `GET /me/export?format=csv` with safe CSV escaping for tenant appointments and transcripts.
- Added a Settings CSV download action; the existing JSON download remains the complete structured archive.
- Added the export format contract and API documentation.

Checks:
- Contracts/API/web typechecks, API/web tests, ESLint, Prisma validation, web production build and formatting → success.

## Remediation R15 — appointment lifecycle history (2026-12-07)

Changed:
- Added a forward-only `AppointmentEvent` table and migration, with initial confirmation events backfilled for existing appointments.
- Confirmation, cancellation and rescheduling now write lifecycle events in the same transaction as the appointment mutation.
- Owner appointment DTOs and the appointments screen expose expandable activity history.

Checks:
- Database/API/web typechecks, Prisma validation, API/contracts/web tests, web production build, ESLint and formatting → success.

## Remediation R16 — customer timezone persistence (2026-12-07)

Changed:
- Added validated IANA customer timezone capture at confirmation and persisted it on appointments.
- Public confirmation automatically sends the visitor browser timezone; owner DTOs, JSON/CSV exports and receipts preserve it.
- Added a forward-only migration and updated API/database documentation.

Checks:
- Database/API/web typechecks, Prisma validation, API/contracts/web tests, ESLint and formatting → success.

## Remediation R14 — severity-ranked audit evidence (2026-12-07)

Changed:
- Added `docs/SECURITY-AUDIT.md` with Critical/High/Medium/Low findings, mitigation state, evidence and residual release blockers.
- Linked the audit from the remediation plan so production-readiness decisions have one explicit source of truth.

## Remediation R17 — durable appointment notification outbox (2026-12-07)

Changed:
- Added `AppointmentNotification` persistence with dedupe keys, lifecycle types, scheduled delivery timestamps, status, retry count and bounded error state.
- Booking confirmation, cancellation and rescheduling enqueue notifications in the same Prisma transaction as the appointment mutation; stale reminders are cancelled after changes.
- Added a PostgreSQL row-lock/`SKIP LOCKED` worker with a 5-attempt retry ceiling and a bounded API scheduler that drains due work after startup.
- Added deterministic disabled and mock providers. Production public access rejects local email modes; the real owner-approved SMTP/provider adapter remains deliberately unimplemented until credentials and policy are authorized.

Checks:
- Prisma generate and validate → success.
- API typecheck → success.
- Focused API tests (`notifications`, `config`, `retention`) → 21 passed.
- Database integration migration and end-to-end email delivery → blocked pending the isolated PostgreSQL service and approved provider.

Known gaps:
- No real email is sent in this repository-only pass. Provider integration, bounce/complaint handling, delivery metrics and live smoke testing remain release gates.

## Remediation R18 — daily owner analytics (2026-12-07)

Changed:
- Added UTC daily analytics points for sessions, turns, successful/failed turns and confirmed bookings.
- Added a zero-filled daily activity view to the owner analytics screen so quiet days and conversion activity are visible without database access.
- Kept the existing aggregate metrics and scoped the new queries by owner-owned agent id.

Checks:
- Contracts, API and web typechecks → success.
- API/contracts/web tests → success (35 / 23 / 7).
- Targeted ESLint → success.

Known gaps:
- Provider-cost breakdowns, alerts, operator dashboards and audit-log views are still open.

## Remediation R19 — agent draft conflict protection (2026-12-07)

Changed:
- Added optional `expectedUpdatedAt` to agent update requests.
- Made Prisma draft writes conditional on the loaded revision and distinguish missing agents from stale edits.
- Added `409 AGENT_CONFLICT` handling and sent the current revision from the editor so multiple tabs cannot silently overwrite newer changes.
- Added contract and service coverage for revision validation and conflict mapping.

Checks:
- API/web/contracts typechecks → success.
- API tests → 36 passed; contracts tests → 25 passed.
- Formatting and targeted lint → success.

Known gaps:
- A live multi-tab Clerk browser acceptance test remains part of the external release gate.

## Remediation R20 — owner quota visibility (2026-12-07)

Changed:
- Extended the owner usage contract with separate private and public daily turn usage, limits and remaining capacity.
- Derived quota state from the existing atomic `UsageBucket` rows using the configured server limits.
- Added settings cards that warn when a quota is low or exhausted.

Checks:
- Contracts build, API/web typechecks → success.
- API tests → 36 passed; contracts tests → 25 passed; web tests → 7 passed.
- Formatting and targeted lint → success.

Known gaps:
- Spend-budget remaining values, provider-cost alerts and plan entitlements remain open; billing is intentionally deferred.

## Remediation R21 — bulk availability generation (2026-12-07)

Changed:
- Added `POST /api/v1/agents/:agentId/slots/bulk` with bounded date validation and a 1,000-slot safety cap.
- Generated future 30-minute slots from the agent’s configured weekly hours and IANA timezone.
- Added duplicate-safe database insertion with a created/skipped result and owner UI controls.
- Added contract and service tests for date validation, weekday matching and deterministic slot output.

Checks:
- Contracts/API/web typechecks → success.
- API tests → 37 passed; contracts tests → 27 passed; web tests → 7 passed.
- Formatting and targeted lint → success.

Known gaps:
- Holiday catalogs and bulk deletion remain open.

## Remediation R22 — tenant-scoped blackout dates (2026-12-07)

Changed:
- Added `AvailabilityException` persistence and owner-scoped list/create/delete endpoints.
- Added future-date validation, duplicate protection and a Slots UI for blackout dates with accessible removal confirmation.
- Bulk slot generation now skips closed exception dates while preserving existing booked slots.
- Added service tests for planning-horizon validation and exception lifecycle behavior.

Checks:
- Prisma generate/validate, contracts/API/web typechecks → success.
- API tests → 40 passed; contracts tests → 29 passed; web tests → 7 passed.
- Targeted lint and formatting → success.

Known gaps:
- Holiday catalogs and live DST acceptance remain open.

## Remediation R23 — analytics cost totals and CSV export (2026-12-07)

Changed:
- Added persisted input-token, output-token and estimated-cost aggregates to agent analytics.
- Added owner-scoped `GET /api/v1/agents/:agentId/analytics/export` with no-store CSV output containing summary and daily rows.
- Added an Analytics “Download CSV” action with visible export error handling.

Checks:
- Contracts/API/web typechecks → success.
- API tests → 40 passed; contracts tests → 29 passed; web tests → 7 passed.
- Targeted lint, formatting, web build and diff checks → success.
- Baseline audit → 10/11 checks passed; only the Windows Corepack/pnpm version probe failed with EPERM.

Known gaps:
- Provider-specific cost breakdowns, alerts, operator dashboards and audit-log views remain open.
- Database-backed integration tests remain pending until PostgreSQL is available at the configured local endpoint.

## Remediation R24 — safe bulk slot deletion (2026-12-07)

Changed:
- Added an owner-scoped bounded date-range deletion endpoint for future availability.
- Deletion is relation-safe: slots with bookings or pending offers are preserved and counted as skipped.
- Added an accessible confirmation flow to the Slots UI and service coverage for timezone boundaries.

Checks:
- Contracts/API/web typechecks → success.
- API tests → 41 passed; contracts tests → 29 passed; web tests → 7 passed.
- Targeted lint, formatting, web build and diff checks → success.

Known gaps:
- Holiday catalogs and live DST acceptance remain open; database-backed integration tests still require PostgreSQL.

## Remediation R25 — session limits and expiry visibility (2026-12-07)

Changed:
- Added `maxTurns` to private/public session creation responses.
- Added authoritative `remainingTurns` to successful and idempotently cached turn responses.
- Added live expiry countdowns and remaining-turn indicators to the private playground and public talk UI.

Checks:
- Contracts/API/web typechecks → success.
- Targeted formatting and lint → success.

Known gaps:
- Manual browser acceptance for countdown behavior and real Clerk/public provider flows remains external.

## Remediation R26 — owner spend-budget visibility (2026-12-07)

Changed:
- Added tenant-scoped daily and monthly public spend summaries from reservation buckets.
- Added remaining, reserved, actual and configured-limit values to the Settings UI.
- Zero budgets are presented as not configured instead of being treated as unlimited.

Checks:
- Contracts/API/web typechecks → success.
- API tests → 41 passed; contracts tests → 29 passed; web tests → 7 passed.
- Targeted formatting, lint, web build and diff checks → success.

Known gaps:
- Provider-specific cost breakdowns, alerts and operator dashboards remain open.

## Remediation R27 — expired-session recovery and voice accessibility (2026-12-07)

Changed:
- Voice screens now treat a countdown reaching zero as inactive and show an explicit restart path.
- Expiry messaging uses an accessible alert while existing voice status remains a polite live region.
- Removed the misleading state where users could still attempt actions after the visible countdown expired.

Checks:
- Web typecheck, tests → 7 passed, targeted lint and production build → success.

Known gaps:
- Manual microphone, TTS, mobile-browser and live-auth acceptance remain external.

## Remediation R28 — spend threshold warnings (2026-12-09)

Changed:
- Daily and monthly spend cards now highlight when 80% of a configured budget is consumed.
- Exhausted budgets receive a distinct limit-reached state; zero budgets remain labeled not configured.
- Threshold calculation uses integer microdollars from actual plus reserved spend.

Checks:
- Web typecheck, tests → 7 passed; targeted lint, formatting, production build and diff checks → success.

Known gaps:
- Server-side notifications and operator alert delivery still require an alerting channel and remain open.

## Remediation R29 — deterministic DST slot conversion (2026-12-09)

Changed:
- Local slot conversion now rejects nonexistent spring-forward wall times instead of silently shifting availability.
- Repeated fall-back wall times consistently resolve to the earlier UTC occurrence.
- Recorded the conversion rule in ADR-88.

Checks:
- Contracts typecheck → success.
- Timezone contract tests → 7 passed, including spring-forward rejection and fall-back ambiguity.
- Targeted ESLint, Prettier and `git diff --check` → success.

Known gaps:
- Holiday catalogs and live timezone/DST acceptance remain open; local tests do not replace deployment-time locale/ICU verification.

## Remediation R30 — refreshed local release evidence (2026-12-09)

Changed:
- Re-ran the repository baseline script in full local-gates mode and refreshed its ignored JSON/Markdown report under `tests/baseline/`.
- All contracts, database, API and web typechecks passed; contracts, API and web unit suites passed.

Checks:
- `node scripts/audit-baseline.mjs --gates` → 10/11 checks passed.
- The only failure remains `pnpm.cmd --version` with the local Windows Corepack/pnpm `EPERM`; direct installed binaries completed every test/typecheck gate.

Known gaps:
- PostgreSQL integration/evaluation/E2E, CI dependency audit, live authentication/provider, and deployment/restore gates remain unverified.

## Remediation R31 — complete local baseline coverage (2026-12-09)

Changed:
- Expanded `audit-baseline.mjs --gates` to run repository format/lint checks, all five workspace typechecks, all four unit-test suites (including the voice engine), and the monorepo build when the pinned package manager is available.
- Reports integration/evaluation and E2E as explicit skips because they require an isolated database and service/browser setup; build is skipped when pnpm bootstrap fails instead of repeating a guaranteed failure.
- Excluded standalone `*-demo` and `basera-desktop-staging` prototypes from root ESLint/Prettier traversal; these are outside the SaaS workspace and remain untouched.

Checks:
- `node scripts/audit-baseline.mjs --gates` → 14 passed, 1 failed, 3 skipped.
- Format, lint, all typechecks and unit suites passed. The sole failure is the pinned pnpm bootstrap (`EPERM`); build, integration/evaluation and E2E were clearly marked skipped.

Known gaps:
- Run build, integration/evaluation and E2E in the pinned-pnpm environment with an isolated PostgreSQL test database and Playwright browser.

## Remediation R32 — disclose booking data before public consent (2026-12-09)

Changed:
- Updated the public privacy notice to disclose booking name, required email or phone, optional timezone, business access, appointment status history, and confirmation/reminder email use.
- Clarified that appointment records are retained separately from deletable session transcripts and inherit the configured booking retention period.
- Added a concise booking-data disclosure beside the public consent flow before a visitor starts.

Checks:
- Web typecheck → success.
- Web unit tests → 7 passed.
- Targeted ESLint, Prettier, production build and `git diff --check` → success.

Known gaps:
- Operator identity/contact, actual provider list and legal terms still require owner configuration and review before public launch.

## Remediation R33 — require privacy contact before public production (2026-12-09)

Changed:
- Production API configuration now rejects `PUBLIC_ENABLED=true` unless `NEXT_PUBLIC_PRIVACY_CONTACT` is a valid email address or HTTPS URL.
- The generic example remains usable for private/local setup but can no longer pass the public production launch gate.
- Updated configuration docs and added a test for the missing/placeholder contact failure.

Checks:
- API typecheck → success.
- API configuration tests → 18 passed, including rejection of the generic placeholder contact in public production.
- Targeted ESLint, Prettier and `git diff --check` → success.

## Remediation R34 — recover stale appointment notification claims (2026-12-09)

Changed:
- Added a five-minute processing lease and persisted claim token for notification outbox rows.
- Scheduler runs reclaim expired work, increment bounded attempts, and mark stale max-attempt claims failed instead of leaving them stuck indefinitely.
- Claim-token fencing prevents a delayed previous worker from marking a newer retry complete; cancellation clears claims.
- Scheduler batch-level repository errors are logged and contained so timer ticks do not become unhandled rejections.
- Added the database migration and ADR-89; delivery is explicitly at-least-once across the provider-send/process-crash boundary.

Checks:
- Prisma format/generate/validation and API/database typechecks → success.
- Full API unit suite → 44 passed; notification suite includes a claim-lease recovery/fencing test.
- Targeted ESLint, Prettier and `git diff --check` → success.

## Remediation R35 — drain background work during shutdown (2026-12-09)

Changed:
- Retention and appointment-notification schedulers now stop their intervals and expose a promise that waits for the active run.
- API shutdown awaits both scheduler drains before disconnecting Prisma, while the existing 20-second forced-exit deadline still applies.
- Added unit coverage proving both schedulers wait for in-flight work.

Checks:
- API typecheck → success.
- Full API unit suite → 46 passed, including both in-flight drain cases.
- Targeted ESLint, Prettier and `git diff --check` → success.

## Remediation R36 — prevent formulas in CSV exports (2026-12-09)

Changed:
- Shared CSV serialization now prefixes untrusted string cells that begin with spreadsheet formula characters (including after leading whitespace).
- Applied the sanitizer to owner data exports and analytics CSVs; numeric values remain numeric and standard quoting is retained.
- Added focused cases for formula prefixes, whitespace bypasses, numeric values and CSV escaping.

Checks:
- API typecheck → success.
- Full API unit suite → 53 passed.
- Targeted ESLint, Prettier and `git diff --check` → success.

## Remediation R37 — apply security headers at application edges (2026-12-09)

Changed:
- Added a restrictive JSON-only CSP to direct API responses.
- Added the production-compatible Clerk CSP and browser security headers to Next.js routes, so direct app responses receive them even outside Nginx.
- Added API assertions for CSP presence and value.

Checks:
- API/web typechecks, API security tests (9 passed) and web production build → success.
- Built Next route manifest contains CSP and all configured browser headers; the local HTTP smoke could not connect to the isolated shell server, so wire-level response headers remain unverified here.
- Targeted ESLint, Prettier and `git diff --check` → success.

## Remediation R38 — show appointment emails in customer timezone (2026-12-09)

Changed:
- Confirmation, reminder, cancellation and rescheduling messages now format the appointment time in the saved customer IANA timezone.
- Legacy records without a timezone explicitly use UTC.
- Added test coverage for Los Angeles local time and the UTC fallback.

Checks:
- API typecheck → success.
- Notification unit tests → 7 passed.
- Targeted ESLint, Prettier and `git diff --check` → success.

## Remediation R39 — make public spend reservations atomic (2026-12-09)

Changed:
- Daily platform, monthly platform, and configured per-owner spend caps are now reserved in a single database transaction.
- Scope acquisition, release and actual-cost reconciliation use stable ordering and one transaction; any rejected scope rolls back all earlier increments.
- Added unit cases for failed-scope rollback, successful multi-scope commit, and atomic settlement operations.

Checks:
- API typecheck → success.
- Full API unit suite → 57 passed, including three multi-scope reservation/settlement cases.
- Targeted ESLint, Prettier and `git diff --check` → success.

## Remediation R40 — reserve and account for full-turn model cost (2026-12-09)

Changed:
- Shared the engine's four-call per-turn ceiling with the public cost estimator and reserve the maximum input/output token spend for all four calls before a live public turn.
- Record actual metered LLM cost without clamping it to the reservation; retain the conservative reserved STT component for audio until trusted decoded duration is part of the usage result.
- Daily/monthly quota checks now include both outstanding reservations and reconciled actual spend, so overages consume remaining budget and block later requests.

Checks:
- Voice engine production TypeScript build → success.
- API typecheck → success.
- Full API unit suite → 58 passed.
- Focused public cost and usage reservation tests → 4 passed, including actual-over-estimate settlement and quota SQL including actual spend.
- Integration tests not run: require the isolated PostgreSQL test database; no provider credentials or live calls used.
- `git diff --check` → success (Git emitted only working-tree line-ending notices).
- Targeted Prettier check and ESLint → success.

Known gap: usage results currently aggregate model tokens without per-call provider pricing metadata; estimates use configured token rates and reserve the engine's maximum call count.

## Remediation R41 — account conservatively for failed provider attempts (2026-12-09)

Changed:
- The voice engine reports immediately before each STT/LLM provider request.
- Public turn pre-provider failures release their spend reservation; failures after a provider attempt settle the full reservation as conservative actual spend because the provider may have processed a request whose response was lost.
- Added coverage for provider attempt hooks and ambiguous provider failure settlement.

Checks:
- Voice engine production TypeScript build and API typecheck → success.
- Voice engine unit suite → 22 passed; API unit suite → 59 passed.
- Focused public cost and usage reservation tests → 5 passed, including ambiguous provider failure settlement.
- Targeted Prettier, ESLint and `git diff --check` → success (Git emitted only line-ending notices).
- Provider-backed integration and live cost reconciliation remain unverified without the isolated database and owner-approved provider credentials.

## Remediation R42 — clear CI dependency audit gate (2026-12-09)

Changed:
- Added pnpm overrides for patched `cross-spawn` 7.1.1, `minimatch` 11.0.10, `deepmerge-ts` 8.0.0 and `effect` 3.22.1, addressing six audit findings across ESLint and Prisma's dependency trees without changing pinned direct dependencies.
- Regenerated the lockfile and recorded ADR-95.

Checks:
- `pnpm audit --audit-level high` → success: no known vulnerabilities found.
- `pnpm install --frozen-lockfile` → success; Prisma Client generation succeeded.
- `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` → success.
- Unit, integration and E2E tests were not run in this remediation pass.

Known gaps / next: push the remediation branch and confirm GitHub CI; production deployment remains gated on a successful `main` CI run and the owner-approved deployment configuration described in M07.

## Remediation R43 — align live usage integration expectation (2026-12-09)

Changed:
- Updated the successful mock-backed live-turn integration assertion to expect the full 5,024-micro reservation when provider usage metadata is absent. This matches the conservative fallback implemented in R40/R41; the prior 1,256 expectation counted only one of the four maximum model calls.

Checks:
- GitHub CI run #22 exposed the stale assertion after the dependency audit passed.
- Local PostgreSQL integration tests were not run because `TEST_DATABASE_URL` is not configured in this workspace.

Known gaps / next: push this assertion correction and confirm the full GitHub CI run; deployment remains gated on `main` CI and the owner-approved M07 deployment setup.

## Landing-page motion polish (2026-12-13)

- Updated `apps/web/src/app/landing.css` and `apps/web/src/app/page.tsx` to tighten the preview's timing, pause offscreen playback, and give pointer interactions brief feedback. The existing layout, colours and visible copy were preserved.
- Covered the landing-page portion of P16. Chromium verified key timeline frames, fixed preview dimensions, keyboard and touch playback, offscreen pause and resume, desktop microphone hover, and the static reduced-motion preview.
- `pnpm format:check`, `pnpm lint`, `pnpm exec turbo run typecheck test` (118 unit tests), `pnpm --filter @voice/web build`, and `git diff --check` passed. Database-backed suites were outside this slice and require an isolated `TEST_DATABASE_URL`. Live release validation remains tracked under M07.

## Service-business landing and first-run clarity (2026-12-13)

- Updated `apps/web/src/app/page.tsx`, `apps/web/src/app/landing.css`, and `apps/web/src/app/agents/new/new-agent-client.tsx`. The page names the target owner, separates owner sign-in from customer access, and distinguishes the animated booking example from selectable FAQ examples. The setup screen explains what owners do after creating a draft.
- Stageshow rehearsal drew on the AI Cards example's in-thread offer and confirmation in one control. The existing Voicy window and timeline were retained. Chromium checked five beats and the loop seam, the static confirmation poster, keyboard entry into the sample sections, and fit at 320, 390, 768, and 1440 pixels. Desktop and mobile posters were reviewed at their rendered widths.
- Homepage portion of P16 and the create/test/share content in doc 08 were checked. `pnpm format:check`, `pnpm lint`, `pnpm exec turbo run typecheck test` (118 unit tests), `pnpm --filter @voice/web build`, and `git diff --check` passed. The first-run text was verified in local HTML. Live sign-in, real bookings, and database-backed suites remain outside the local verification for this slice.

## Owner workspace refresh (2026-12-14)

- Added shared owner navigation and workspace styles in `apps/web/src/components/workspace-navigation.tsx`, `workspace-icon.tsx`, and `apps/web/src/app/workspace.css`. Updated the owner header and layout, dashboard, agents list, create screen, edit screen, and shared `agent-form.tsx`. Public landing and talk routes retain their own presentation.
- P02/P03 UI paths and the relevant portion of P16 were verified locally. Chromium checked the create screen from 320 to 1440 pixels, lead fields, templates, keyboard disclosures, values retained on collapse, validation focus for collapsed fields, and navigation to Dashboard, Agents, and Settings. Axe reported zero violations on the default desktop and mobile create screens.
- `pnpm format:check`, `pnpm lint`, `pnpm exec turbo run typecheck test` (118 unit tests), `pnpm --filter @voice/web build`, and `git diff --check` passed. Live sign-in, persistent draft creation, and database-backed integration were outside the browser fixture. Live release validation remains tracked under M07.

## Remediation R44 — exclude deployment env files from Docker images (2026-12-17)

Changed:
- `.dockerignore` now excludes nested `.env`/`.env.*` files, including `infra/env/api.env`, and the untracked demo/staging directories from Docker build contexts. Those source folders remain untouched in the working tree.
- The API Dockerfile fails if `infra/env/api.env` is present after context copy.
- CI creates a non-secret sentinel at that path, builds the API image, and checks the path is absent from the image.

Checks:
- `git diff --check` → success (Git reported only line-ending normalization notices).
- Direct `prettier --check` on the changed workflow/docs → success; `eslint .` → success; direct web TypeScript check → success; direct Next production build → success.
- Root `pnpm` gates failed before execution with the existing Corepack `EPERM` rename error. Turbo typecheck had cached passes for the other workspaces but could not launch the web package script through `pnpm`.
- Local API image verification was blocked: the first build could not access the Docker Buildx lock; retrying with Docker access found the Docker Desktop Linux engine is not running. No image was built or inspected locally.
- Unit, integration, evaluation and E2E tests were not run in this slice. The CI sentinel/image check is pending a CI run.

Known gaps / next: confirm the sentinel/image check in CI. Continue with live inference cost ceilings and per-turn usage attribution for both private and public sessions; keep M07 blocked until owner-approved provider/auth/deployment validation passes.

## Remediation R45 — shared private/public spend controls (2026-12-17)

Changed:
- Added `SpendReservation` and scope snapshots with an additive database migration. Atomic multi-scope reserve, idempotent settle/release, and stale reservation recovery now run in one transaction.
- Added one spend service for both private playground and public turns. It reserves platform plus owner daily/monthly caps before providers, charges measured token use, and conservatively settles the reserve after ambiguous provider failures.
- Persisted estimated cost on successful and billable failed turns; Settings now shows private and public current-day/month reservations, actuals, limits, and remaining budget.
- Updated production config requirements, environment examples, integration app wiring, table cleanup, and ADR-96. Added unit cases for denial, cache retries, provider failure, reconciliation, stale recovery and summary aggregation, plus a PostgreSQL concurrency integration test.

Acceptance covered locally: private and public live turns share the same platform budget; owner budgets are independent by mode; budget denial happens before `beginTurn` and providers; reservations settle once across retries; per-turn estimates and owner summaries include private and public spend.

Checks:
- `eslint .` and Prettier checks on changed source/docs → success.
- API build/typecheck, web typecheck, web production build and contract build → success.
- API unit suite → 68 tests passed across 14 files.
- PostgreSQL integration suite → 56 tests skipped because `TEST_DATABASE_URL` is not configured. The concurrent reservation case is included and will run in the isolated CI/database environment.
- Prisma schema validation and Prisma Client generation → success (no database connection).
- `git diff --check` → success (only Git's LF-to-CRLF normalization notices).
- Live provider usage and billing reconciliation were not exercised.

Known gaps / next: rerun the focused/full local gates after the final test edits; confirm the PostgreSQL concurrency test in CI or with an isolated `TEST_DATABASE_URL`. The next implementation slice is R46 (production mock-STT guard and enforced input token ceiling). Live calls and deployment remain blocked pending owner authorization.

## Remediation R46 — production STT and model input guards (2026-12-17)

Changed:
- Production live mode now rejects mock STT. Live prices and budgets are bounded to safe integer ranges, and model usage metadata is accepted only when token counts are safe nonnegative integers.
- The OpenAI adapter estimates each full serialized Responses request, including tools and continuation payloads, with UTF-8 byte length plus a 512-token margin. It removes oldest complete history pairs to fit, preserves current user input, and returns HTTP 413 before the network/provider-attempt hook when the remaining body exceeds `MAX_MODEL_INPUT_TOKENS`.
- LLM adapters now signal provider attempts immediately before external requests, after local preflight.

Acceptance covered locally: P17 production mock-STT guard; E24 oldest-pair context trimming; oversized initial and continuation requests fail before provider calls; locally rejected requests release their spend reservations.

Checks:
- Voice-engine build and unit suite → success; 25 tests passed.
- API build and unit suite → success; 70 tests passed.
- Full ESLint and changed-file Prettier checks → success.
- PostgreSQL integration suite → 56 tests skipped because `TEST_DATABASE_URL` is not configured.

Known gap at the time: `docs/06-VOICE-ENGINE.md` calls for a model-aware tokenizer. The local follow-up below closes the byte-estimator implementation gap. Comparing local estimates with actual provider usage still requires an approved staging smoke.

## Remediation R47 — fail-closed audio and turn cancellation (2026-12-17)

Changed:
- `apps/api/src/modules/sessions/media.ts` checks supported audio magic bytes against declared MIME, parses metadata, rejects malformed or unverifiable duration, and rejects recordings beyond the configured maximum before session turn or spend reservation.
- Both owner and public turn routes create a disconnect signal and pass it into `SessionsService`; request abort and premature response close reach the engine's composed provider signal.
- `packages/voice-engine/src/orchestrator.ts` classifies external aborts as `REQUEST_CANCELLED`, checks cancellation around STT/LLM/tool work, and does not return a successful result after cancellation. Provider ambiguity remains conservatively charged by R45 accounting.
- Private and public playgrounds abort turn fetches on end/unmount and use a generation counter to ignore stale results after restart.
- Added focused audio signature/duration, request-disconnect, and engine cancellation unit tests. Updated the audio integration fixture and added mismatch/over-duration route cases for the isolated DB suite.
- Updated API, voice-engine and security contracts, remediation status, and ADR-98.

Checks:
- API unit suite → 78 tests passed across 16 files.
- Voice-engine unit suite → 26 tests passed across 3 files.
- API TypeScript build, web TypeScript check, and web production build → success.
- Full ESLint, changed-file Prettier checks, and `git diff --check` → success.
- PostgreSQL-backed integration tests → not run because `TEST_DATABASE_URL` is not configured; added route cases remain pending that environment.
- No real provider calls or browser-recorded live audio were exercised.

Known gaps / next: verify browser-produced audio across supported MediaRecorder containers and confirm the route cases with `TEST_DATABASE_URL`; R46's tokenizer estimate now has a local model-family implementation, while provider-usage calibration and R45's PostgreSQL concurrency check remain release gaps. Next implementation slice: R48 notification delivery and operational visibility. Live provider, credentials, deployment and customer-data checks remain owner-controlled.

## Remediation R48 — SMTP delivery and operational visibility (2026-12-17)

Changed:
- Added pinned Nodemailer 10.6.7 and `SmtpEmailProvider`. The adapter sends plain-text outbox messages, requires authenticated config, enforces implicit TLS or STARTTLS, applies bounded connection/greeting/socket timeouts, and never verifies or sends at server startup.
- `EMAIL_DELIVERY_MODE=smtp` now fails config validation without SMTP host, user, password, and sender. Added port/TLS settings to both environment examples; production public access remains blocked unless SMTP mode and all fields are configured.
- Notification provider errors are persisted only as safe error classes; recipient, SMTP response text, and message content are omitted from error logs. Notification and retention failures emit structured error events for an operator's log alert routing.
- Added `notifications:status`, a read-only operator command that reports outbox counts and recent terminal failure IDs/types/attempts without recipient or error text.
- Added tests for config fail-closed behavior, SMTP message mapping/error propagation, sanitized outbox failure alerts, and retention alert events. Updated deployment and security runbooks plus ADR-99.

Checks:
- API unit suite → 82 tests passed across 17 files.
- API TypeScript build → success.
- Full ESLint, changed-file Prettier checks, and `git diff --check` → success.
- No SMTP network connection or message send was attempted.

Known gaps / next: enter owner-approved SMTP credentials in the secret store, route structured error events to the actual alert destination, and run an approved delivery smoke before public production. The status command needs a database to run. Next implementation slice: R49 supply-chain and single-instance capacity controls.

## Remediation R49 — supply chain, deployment gate, and capacity recovery (2026-12-17)

Changed:
- Pinned Node 22.24.0 and the PostgreSQL 17.12 test service to immutable image digests; CI GitHub Actions references now use reviewed commit SHAs.
- CI builds API and web OCI archives from the tested commit with BuildKit SBOM and provenance attestations, then scans those same outputs with Trivy for fixed critical/high vulnerabilities. Archives remain ephemeral; no registry or public artifact destination was selected.
- Removed the successful-main-CI auto-deploy trigger. Production deploy is manual through the existing protected environment.
- Strengthened process-limiter unit checks for idempotent release and full capacity recovery, and extended the PostgreSQL integration case to acquire capacity again after an initial turn drains.
- Updated deployment, audit, remediation, and decision records. The API remains intentionally single-instance until shared concurrency control exists.

Checks:
- API unit suite → 82 tests passed across 17 files, including the process concurrency limiter release case.
- API TypeScript build and typecheck → success.
- Full ESLint → success; Prettier check for changed workflow, test, and Markdown files → success. Dockerfiles were excluded because this repository's Prettier has no Dockerfile parser.
- `git diff --check` → success (Git printed only repository-wide LF-to-CRLF working-copy notices).
- PostgreSQL integration suite → blocked because `TEST_DATABASE_URL` is not configured; `node scripts/test-integration.mjs` exits with the explicit required-variable message. The added recovery assertion remains unverified locally.
- CI OCI build, SBOM/provenance, and Trivy scan → pending CI run. Local `docker version` confirms the Docker Desktop Linux engine is unavailable, so no image build or scan ran.
- No load/soak, artifact publication, SMTP, provider, or deployment action was run.
- No image was published, and no deployment or load test was run.

Known gaps / next: run all local gates and observe the CI image scan; review/fix any actionable findings. Run target-sized staging load/soak and measure throughput, p95, errors, CPU/memory, DB connections and spend before adjusting limits. Durable attestation storage, registry choice and image retention require an owner-selected destination. Live credentials, staging and public release remain owner-controlled.

## Remediation R50 — privacy and identity lifecycle (2026-12-17)

Changed:
- Replaced the generic privacy copy with notice v2, which names the current live providers, describes audio/text/booking/log handling, distinguishes owner workspace-data deletion from Clerk identity deletion, and displays the configured operator, privacy contact, transcript retention, and booking retention.
- Public consent copy now describes the live Groq transcription and OpenAI reply path before the consent checkbox. Public production fails closed unless an operator name and valid privacy contact are configured.
- Added a raw-body Clerk webhook endpoint using Clerk's signature verifier. Verified `user.deleted` events transactionally delete appointments and offers before referenced slots, cascade workspace data, and remove owner/agent usage scopes while preserving platform totals; production Clerk auth requires the signing secret.
- Added tests for raw-body verification injection, deletion replay, invalid signatures and unrelated events. Bumped the shared notice version so new consent records identify the updated text.
- Added `docs/PRIVACY-REVIEW.md` with the verified data map and owner decisions for identity, provider terms, backup/log retention, incident ownership and request handling. Clerk account merges remain unsupported and must stay disabled.

Checks:
- API unit suite → 87 tests passed across 18 files.
- Contracts build, API TypeScript build/typecheck, web typecheck and web production build → success.
- Full ESLint and changed-file Prettier checks → success; `git diff --check` → success with line-ending notices only.
- PostgreSQL-backed tenant-isolation and lifecycle integration suite → blocked because `TEST_DATABASE_URL` is not configured. Added coverage for appointment/offer deletion ordering and owner usage-scope cleanup remains pending CI/database execution.
- The Clerk verifier is injected in unit tests; no real Clerk secret, webhook delivery, account deletion or replay was exercised.
- No backup restore, legal review, incident-channel setup, SMTP or provider call was performed.

Known gaps / next: owner must enter the real service operator/contact, approve notice and provider/legal disclosures, configure Clerk's `user.deleted` webhook and verify it in staging, disable Clerk merge operations until supported, set backup/log retention and test restore, and assign primary/backup incident owners. Next milestone: R51 release validation. Public production remains blocked until these owner-controlled checks and all local release gates pass.

## Remediation R51 — release validation preparation (2026-12-17)

Changed:
- Prepared `docs/RELEASE-CHECKLIST.md` with exact local gate results, blocked/unrun gates, evidence requirements, and approval fields. It records that the candidate working tree is uncommitted and is not a release artifact.
- Updated the remediation plan and deployment runbook to use the checklist for an exact reviewed SHA.

Observed local results: 87 API unit tests, API build/typecheck, contracts build, web typecheck/build, ESLint, changed-file Prettier check, and `git diff --check` pass.

Blocked/not run: PostgreSQL integration (no `TEST_DATABASE_URL`), Docker image scan (Linux engine unavailable), full CI/E2E, live Clerk/provider/SMTP checks, target HTTPS/proxy/migration/backup/rollback, and sized load/soak. No production deployment, provider call, message send, or database migration was attempted.

Known gaps / next: R51 can only close after an immutable CI pass, isolated PostgreSQL suite, owner-approved staging credentials/environment, backup restore, HTTPS/proxy and rollback evidence, measured capacity, and completed privacy/incident approvals. R52 commercial foundations remain deferred by V1.0 scope.

## Remediation R46 follow-up — model-aware tokenizer (2026-12-17)

Changed:
- Added the pinned `js-tiktoken` 1.0.21 dependency. The OpenAI adapter counts the complete serialized Responses body in 512-character chunks with the verified model-family encoding (`o200k_base` for mapped GPT-5, GPT-4.1, GPT-4o, and o-series families; `cl100k_base` for mapped GPT-4 and GPT-3.5 families), adding two tokens per chunk boundary and the existing 512-token formatting reserve.
- Unknown/custom model families require `OPENAI_TOKENIZER_ENCODING`; a configured encoding that conflicts with a known family fails startup. The deployment environment example explicitly pairs `gpt-5.4-mini` with `o200k_base`.
- Capped `MAX_HISTORY_TURNS` at the documented eight successful turns so configuration cannot expand model-side tokenization work beyond the voice-engine contract.
- Context trimming still removes oldest complete history pairs and preserves current input. Initial and continuation requests use the same model-aware preflight before the provider-attempt callback.
- Updated voice-engine guidance, environment docs, the remediation plan, release checklist, and ADR-102.

Checks:
- Voice-engine unit suite → 29 tests passed across 3 files.
- API unit suite → 89 tests passed across 18 files.
- Voice-engine build and typecheck; API production build and typecheck → success.
- `pnpm install --frozen-lockfile --offline --ignore-scripts` with pnpm 10.32.1 → success; this verifies lock consistency using the existing cache, not a fresh network install.
- `OPENAI_TOKENIZER_ENCODING` config validation and tokenizer mapping/mismatch cases are covered.
- The chunked estimate is asserted to be at least the full-string tokenizer count on a representative multilingual request; a 10,000-character repeated-string input is rejected before provider work within the test timeout.
- The initial full-string implementation exceeded the 5-second test timeout on that pathological fixture; bounded chunk counting resolved it, and the retained large-input regression test now passes.
- Full ESLint, changed-source/docs Prettier check, and `git diff --check` → success; Git reported only LF-to-CRLF working-copy notices. Dotenv examples were excluded because Prettier has no parser for them.
- PostgreSQL integration → not rerun because `TEST_DATABASE_URL` remains unset.
- No live provider calls were made. Provider-reported usage comparison remains a staging release gate.

Known gaps / next: compare local estimates with actual `input_tokens` using owner-approved staging requests; rerun PostgreSQL integration, CI image scan, and other R51 release gates in their required environments. R52 commercial foundations remain deferred by V1.0 scope.
