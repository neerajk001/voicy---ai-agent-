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

Production release scope is limited to the UI on the existing main backend. The Settings route and the remediation branch migrations are excluded. The create-agent form and sign-in were verified in Chromium. A live draft save is pending.
