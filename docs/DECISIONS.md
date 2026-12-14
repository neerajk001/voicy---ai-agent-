# Architecture decision log

| ID | Decision | Reason / tradeoff |
|---|---|---|
| ADR-01 | Turborepo with web + API, reusable engine | Existing VPS and separate backend; manageable two-service deployment |
| ADR-02 | Cascaded push-to-talk first | Transparent pipeline, low cost, easier evaluations; no natural interruption yet |
| ADR-03 | OpenAI Responses, optional Groq STT, browser TTS | User has OpenAI key, keep audio costs low; variable browser voices |
| ADR-04 | PostgreSQL/Prisma, Neon default | Reliable constraints, avoid VPS DB operations until sized; self-host option |
| ADR-05 | No Redis/BullMQ until scaling need | PostgreSQL leases/quotas suffice for one instance; avoid queue latency |
| ADR-06 | Explicit UI confirmation, not model-only booking | Prevent unintended actions; spoken-only confirmation deferred |
| ADR-07 | Private sandbox bookings | Playground must never mutate live appointments |
| ADR-08 | Draft/published snapshot and revocable link | Reproducibility and owner control |
| ADR-09 | No raw audio storage | Lower cost and privacy risk; transcript is still sensitive |
| ADR-10 | Mock-first, live and public off by default | Avoid unapproved spend and public exposure |
| ADR-11 | Fictional salon/studio for beta | Avoid real medical/health data and compliance claims |
| ADR-12 | Configurable model and price IDs | Provider catalogs change; no deprecated fixed defaults |
| ADR-13 | Pin Node 22 LTS, pnpm 10.32.1, TypeScript 5.9.3 | Stable line for Next 16; typescript-eslint 8.x supports TS < 6.1, so TS 7 is deferred |
| ADR-14 | Next 16.4.6 + React 19.3.1, Express 5.3.0 | Current stable majors; App Router and same-origin `/api/v1` per architecture doc |
| ADR-15 | Prisma 6.19.3 (not 8.0 RC) | `latest` dist-tag points at an RC; pin the newest stable 6.x, revisit at M02 schema work |
| ADR-16 | Workspace packages compile to `dist`; turbo orders `build` before `typecheck`/`test` | API resolves `@voice/*` via package exports; no TS path aliases leaking into runtime |
| ADR-17 | Dev PostgreSQL host port 5435 | 5432–5434 already occupied locally; avoids touching unrelated containers |
| ADR-18 | Env loading via `process.loadEnvFile` (root `.env`), Zod-validated | No dotenv dependency; safe startup failure without printing secret values |
| ADR-19 | Engine providers use injected structural clients; OpenAI/Groq SDKs only in API composition | Keeps `@voice/engine` free of SDK/Express/Prisma imports; request-shape tests run without credentials; SDK `maxRetries: 0` and turn deadline bound calls |
| ADR-20 | Mock providers are deterministic and never assert real business facts | Mock replies are labelled and avoid inventing hours/prices; live mode is separately gated |
| ADR-21 | Dev playground is API-route gated (`NODE_ENV !== production`) and page-level 404 in production | Spike must not become a public endpoint; replaced by the private playground in M02/M03 |
| ADR-22 | Next standalone output deferred to M06 Docker work | `next start` warns against `output: standalone`; re-enable with standalone server + static asset copy when containerizing |
| ADR-23 | M01 accepts audio without server-side duration probing | Byte size and MIME are validated; decoded-duration probe lands in M03, so the 30 s cap is client-enforced for now |
| ADR-24 | Five-agent cap serialized per owner with `pg_advisory_xact_lock(hashtext(ownerId))` | Deterministic under concurrency without SERIALIZABLE retries; transaction `maxWait` raised to 15 s because Prisma's 2 s pool wait failed under parallel creates |
| ADR-25 | User upsert retries once on Prisma `P2002` before re-reading | Concurrent first requests race the unique `clerkId`; fallback keeps auth idempotent |
| ADR-26 | Test auth (`x-test-user-id`) only when `AUTH_MODE=test` and `NODE_ENV=test`; Clerk mode without keys returns 503 | No production bypass; CI uses a dedicated test DB and test server composition |
| ADR-27 | Web renders an explicit Clerk setup notice when keys are absent; publishable key required at build, secret at runtime | Keeps local builds usable without credentials while avoiding a fake sign-in path |
| ADR-28 | Next 16 `proxy.ts` replaces deprecated `middleware.ts` | Next 16 warns on the middleware convention; proxy uses the same Clerk handler behind a key guard |
| ADR-29 | Dedicated `voice_studio_test` database and `pnpm test:integration` script that builds packages and applies migrations | Integration tests must not touch the dev/prod database; CI creates the test DB and runs both suites |
| ADR-30 | Turn start serializes on a `SELECT … FOR UPDATE` session row; partial unique index allows one `PROCESSING` turn; same `clientTurnId` returns cached terminal state | Prevents double inference under concurrency and makes network retries idempotent; stale leases are failed as `TURN_TIMEOUT` |
| ADR-31 | Daily usage is reserved with one conditional `INSERT … ON CONFLICT … WHERE turns < limit` | Atomic quota check without a second round trip; rejected turns never reach providers |
| ADR-32 | Audio duration uses `music-metadata` best-effort parsing | Rejects known over-limit audio; live MediaRecorder containers that omit duration are still bounded by bytes/MIME and the 30 s client cap |
| ADR-33 | Context = last 4 successful turns (≤8 messages) plus instructions capped at 6,000 chars | Keeps the mock/live prompt bounded without dropping the current input; full token-count budgeting remains M06 |
| ADR-34 | M01 dev turn route/page removed; per-agent owner playground + session history replace it | V0.2 requires authenticated sessions and persisted transcripts; no unauthenticated inference endpoint remains |
| ADR-35 | Session history for archived agents stays accessible to the owner | Owners can review past conversations after archiving without re-activating the agent |
| ADR-36 | Timezone helpers live in contracts using Intl two-pass conversion | Avoids a Temporal dependency; unit tests cover a DST transition and invalid local dates |
| ADR-37 | Engine tool loop is capped at 3 tool calls / 4 model calls; API records safe ToolExecution rows | Matches PRD limits; customer names are omitted from audit arguments and raw prompts never reach logs |
| ADR-38 | A new proposal expires the prior pending offer; offer TTL is min(120 s, session expiry, slot start) | Enforces one pending offer per session without an LLM-controlled hold; stale offers cannot be confirmed |
| ADR-39 | Private confirmation returns a sandbox receipt id and creates no appointment; public confirmation inserts atomically behind a partial unique slot index | Playground must never mutate live bookings; the race loser gets 409 SLOT_UNAVAILABLE |
| ADR-40 | Slots are 30-minute UTC-grid rows with DB duration/grid CHECKs; owner deletion blocked when referenced | Makes DST/overlap handling deterministic and preserves booking audit history |
| ADR-41 | Tool/booking integration uses a scripted tool-calling LLM; mock default never calls tools | Keeps tests deterministic and credential-free while still exercising the real registry, DB transactions and UI contract |
| ADR-42 | Public tokens are 32 random bytes, returned once, and stored only as SHA-256 hashes | Token theft from DB dumps is bounded; tokens never enter URLs, logs or the public display payload |
| ADR-43 | Public access is gated by PUBLIC_ENABLED; publish in production requires live AI plus public flag; unmockable guard | Kill switch and mock-publish guard prevent accidental public exposure; tests use NODE_ENV=test with mock providers |
| ADR-44 | Rate limits use HMAC'd IP keys and UTC-window UsageBucket rows (10m starts, daily IP/agent/global turns) | No plaintext IP storage; atomic reservations fail closed; HTTP 429 carries RATE_LIMIT/QUOTA_EXCEEDED |
| ADR-45 | Unpublish/archive revokes active public sessions; republish rotates the slug but leaves existing sessions on their snapshot until expiry | Matches revocable-link semantics without breaking in-flight allowed sessions; archive is the hard stop |
| ADR-46 | Public routes are mounted before owner routes and only attach a visitor context when the scoped token matches; owner routes are now PRIVATE-only | Prevents owner-token impersonation while sharing the documented /sessions/:id/turns path |
| ADR-47 | Analytics use SQL percentile_cont over scoped turns; retention is an explicit operator command, not an in-request job | Keeps read paths cheap and destructive purges auditable via dry-run |
| ADR-48 | Live public inference is refused when daily/monthly budgets are zero | Cost gate fails closed before provider calls; full per-turn cost reservation remains a live-mode task |
| ADR-49 | Next standalone output re-enabled for the web image | Docker runtime uses apps/web/server.js; local next start warns but remains a dev convenience |
| ADR-50 | /api/v1/* proxying is a runtime route handler, not Next rewrites | Rewrites bake the target at build; the handler reads API_INTERNAL_URL at runtime, verified in Docker |
| ADR-51 | Eval runner maps 30 acceptance cases to deterministic unit/integration tests and writes JSON/Markdown reports | Avoids duplicating scenarios; explicitly not a live-model accuracy claim |
| ADR-52 | API Docker image copies the built workspace rather than a pruned deploy | pnpm workspace symlinks broke under prune; correctness first, image-size optimization deferred |
| ADR-53 | M06 marked complete on local gates; GitHub CI execution and audible-TTS/live-provider checks remain external | Fake-microphone E2E, axe/keyboard/mobile checks, contract artifact and hardened Docker smoke now pass locally; no CI pass is claimed |
| ADR-54 | Clerk control components replaced with `<Show when="signed-in|signed-out">` | `@clerk/nextjs@7` (Clerk Core 3) removed `SignedIn`/`SignedOut`; rendering them 500s every page once keys are configured. `Show` is the supported replacement; web typecheck and pages verified |
| ADR-55 | Live public turns reserve worst-case microdollars before inference (daily + monthly `UsageBucket` windows) | Reservation = `ceil(inputTokens*price/1e6) + ceil(outputTokens*price/1e6) + ceil(audioSeconds*sttPrice/60)`; a conditional `INSERT … WHERE micros <= limit` plus `ON CONFLICT … WHERE reserved+micros <= limit` fails closed with 429 `QUOTA_EXCEEDED`. Reserve-only (no refund/reconcile yet) is deliberately conservative |
| ADR-56 | Process-level `ConcurrencyLimiter` (`MAX_CONCURRENT_TURNS`, default 4) wraps `runTurn` | Per-session lease guards one turn per session but not total in-flight turns. The limiter rejects excess turns with 429 `CONCURRENCY_LIMIT` and marks the turn `FAILED`, so a single instance cannot over-subscribe providers. Multi-instance coordination remains a future gateway/DB concern |
| ADR-57 | `TRUST_PROXY` sets Express `trust proxy` as a hop count or CIDR list; `true` is rejected | Nginx overwrites `X-Forwarded-For` with `$remote_addr`, so `TRUST_PROXY=1` yields the real client IP for HMAC rate limits. Rejecting `true` prevents arbitrary client-supplied XFF from spoofing quotas |
| ADR-58 | Retention is refactored into `RetentionService` + `PrismaRetentionStore`; an optional in-process scheduler (`RETENTION_SCHEDULER_ENABLED`, default off) runs it on an interval | Keeps the operator `pnpm retention` command and adds unattended daily cleanup without cron/Redis. Disabled by default because purges are destructive; runs are serialized and logged with counts |
| ADR-59 | Manual deploy workflow uses `DEPLOY_HOST`/`DEPLOY_USER`/`DEPLOY_SSH_KEY` and pins the host key with `StrictHostKeyChecking=accept-new` instead of a `DEPLOY_KNOWN_HOSTS` secret | Fewer owner-managed secrets; `ssh-keyscan` returned no host keys against this host, so accept-new is used and the key is verified on subsequent connections. Tradeoff is trust-on-first-use. Deploy stays `workflow_dispatch` + protected `production` environment (no auto SSH) |
| ADR-60 | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`/`NEXT_PUBLIC_APP_URL` become web Docker **build args** sourced from `infra/env/api.env` | Next inlines `NEXT_PUBLIC_*` at build time; runtime-only env would ship a blank Clerk key. Compose passes them as build args while the secret key stays runtime-only |
| ADR-61 | Phase 1 adds an optional structured `businessProfile` inside the versioned agent config and shares publish-readiness checks between API and web | Optional keeps existing draft snapshots and fixtures readable; templates, services, weekly hours and location improve answer quality without a destructive schema migration. Blocking checks are enforced server-side; knowledge completeness remains a recommendation so existing agents do not break unexpectedly |
| ADR-62 | Agent editing uses a client-side serialized draft snapshot plus `beforeunload` protection; publish state compares agent `updatedAt` with `publishedAt` | Avoids a migration while covering accidental navigation and clearly distinguishes a live revision from newer unpublished draft changes. Server state remains authoritative after save/publish |
| ADR-63 | Public booking confirmations display the business timezone, optionally the visitor timezone, and generate a standards-based `.ics` calendar file client-side | Appointment rows remain UTC in storage; showing both zones prevents ambiguity and calendar export adds immediate value without requiring an email/calendar provider integration |
| ADR-64 | Browser speech uses the saved voice URI/name when available and falls back to the browser default; failed typed turns restore the original input | Browser voice catalogs differ by device, so selection is best-effort and never blocks text replies. Preserving failed input makes transient provider/network errors recoverable |
| ADR-65 | Owner record screens append cursor-paginated API results with a Load older action instead of fetching unbounded lists | Keeps the existing stable cursor contract and limits initial payloads while making older sessions/appointments reachable without a new state-management dependency |
| ADR-66 | Analytics adds derived turn-success and booking-conversion rates while retaining raw counts and latency metrics | These ratios make the existing stored events actionable without pretending to have visitor attribution or provider-cost data that is not yet captured |
| ADR-67 | Privacy contact is a public web build variable with a safe operator fallback, and public consent links directly to `/privacy` | Avoids shipping a fake email address while keeping local/demo builds usable; production deployment must set a reviewed contact value |
| ADR-68 | Production deploys always use `docker --context private compose` with `compose.yml` + `compose.shared.yml` and no arbitrary environment snapshot override | The VPS default daemon hosts unrelated production workloads; explicit rootless context checks prevent cross-project changes, while the permanent env file keeps future web build/runtime values synchronized |

Open assumptions: VPS OS/resources/domain/existing services unknown; database choice subject to owner; monthly AI budget unknown (default zero); real auth credentials and current model availability unverified; target Chromium first; single-owner tenancy; English-first; fixed 30-minute slots. These are proposed defaults, not user-confirmed business requirements. Record future decisions with context, alternatives, consequences and date; obtain approval for material scope changes.

- New-agent workspace uses the Voicy landing-page visual language with a focused form card, setup guidance panel, violet/lime accents and responsive stacking. Existing AgentForm fields and submit behavior remain the source of truth.
- New-agent workspace follows the approved reference direction with a dark charcoal shell, amber waveform accent, compact three-step setup rail and restrained bento cards. The Voicy waveform mark replaces decorative sparkle treatment.
- Dashboard, Agents and Privacy use the same charcoal/amber workspace shell with route-aware amber navigation and responsive bento/list surfaces. Existing data and action contracts remain unchanged.






- Landing demo uses bounded local scripted conversations, browser speech synthesis and in-memory sample booking state. Live inference and microphone transcription require separately approved provider configuration and budgets.

- Landing preview now uses a fixed-height five-second CSS animation with reserved message space, pause control and reduced-motion support, per owner request.

- Preview cycle extended to nine seconds for reading time. Cursor click, green confirmation, customer-turn waveform and fade-out share one animation timeline; mobile uses a compact voice strip.

- User-facing brand is Voicy. Initial logo direction uses a white waveform-shaped v on a violet rounded tile, shared by landing/app headers and favicon. The specification codename remains historical project context.


- The landing receptionist preview retains its nine-second timeline and pauses while offscreen. The playground waveform plays one short sequence on pointer hover. Reduced-motion users get a static transcript and booking confirmation.

- Landing-page copy addresses appointment-based service-business owners. The booking walkthrough is marked as a sample, and the first-run form describes the real draft, test, and publish sequence.

- Owner routes share a persistent desktop navigation rail and a compact mobile header. Agent creation and editing use one form with optional groups that reopen for validation errors. The create screen keeps first-run guidance beside the form and labels its example conversation as a sample.

- The UI release keeps the production backend, existing authentication, and database schema. Links and booking copy match the features present on main.
