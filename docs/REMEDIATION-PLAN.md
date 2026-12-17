# Voice Studio remediation plan

Created: 2026-12-07<br>
Execution plan updated: 2026-12-17<br>
Status: implementation in progress; no deployment or live-provider calls authorized

The severity-ranked audit and residual release blockers are recorded in
[`docs/SECURITY-AUDIT.md`](SECURITY-AUDIT.md).

## Ordered execution checklist

Complete each local code slice and its focused tests before moving to the next. Live-provider
requests, paid usage, production deployment, and customer-data smoke tests remain blocked until
explicit owner approval. Preserve the untracked demo/staging directories; only exclude them from
Voice Studio image contexts.

| Order | Slice | Status | Exit evidence |
|---|---|---|---|
| R44 | Docker context: exclude dotenv files and unrelated demo/staging directories; fail the API image build if the deployment env file enters the image | Implemented; image verification pending | CI sentinel image check passes; confirm no env file or sentinel in final API image |
| R45 | Spend control: meter private and public live turns under shared platform and per-owner limits; persist per-turn estimated cost; expose private/public reservations and actuals | Local implementation complete; isolated DB concurrency check pending | Unit tests cover pre-provider denial, cache retry, conservative provider-failure settlement, idempotent reconciliation, stale recovery, and cost aggregation; PostgreSQL concurrency test is added but needs `TEST_DATABASE_URL` |
| R46 | Live-mode guardrails: reject mock STT in production; enforce token input ceiling; make configured model and pricing assumptions explicit | Local guards and model-family tokenizer estimate implemented; provider usage calibration pending | Provider adapter counts the serialized request in bounded chunks with the mapped OpenAI tokenizer and reserves, trims oldest history pairs, and rejects oversized initial/continuation requests before calls; compare against reported usage during approved staging smoke |
| R47 | Audio and turn reliability: validate file signatures and duration fail-closed; propagate client cancellation into provider calls | Local implementation complete; database-backed route checks pending | Unit checks cover signature/MIME mismatch, malformed and unverifiable audio, duration rejection, disconnect signal lifecycle, and engine cancellation; PostgreSQL route suite requires `TEST_DATABASE_URL` |
| R48 | Booking delivery and operations: implement the approved SMTP adapter, expose failed outbox work, and alert on notification/retention failures | Local implementation complete; credentials, smoke and alert routing remain owner-controlled | Nodemailer SMTP adapter requires complete settings and TLS; unit/outbox tests pass; status command lists failed IDs without customer data; structured error events are available for production alert routing |
| R49 | Supply chain and capacity: add image vulnerability checks and provenance, pin runtime image versions, test single-instance limits and recovery | Local implementation complete; CI image scan and target load/soak evidence pending | CI builds immutable OCI images with SBOM/provenance and blocks fixed critical/high findings; concurrency tests show rejection and slot recovery; sized staging report records throughput, p95 latency, errors, and memory |
| R50 | Privacy and identity: replace template privacy details, verify Clerk lifecycle and tenant isolation, document deletion/backup retention and incident ownership | Local safeguards/documentation implemented; policy choices and live Clerk verification remain owner-gated | Public notice maps to configured providers/contact/retention; verified `user.deleted` removes local data; staging deletion/replay, tenant matrix, approved disclosures, backup window, incident owner and operator identity are recorded |
| R51 | Release validation: current-head full CI, staging auth/provider smoke, HTTPS/proxy, migrations, backup restore, rollback, retention and controlled booking | Checklist prepared; CI, database and staging gates remain blocked/not run | Complete [`docs/RELEASE-CHECKLIST.md`](RELEASE-CHECKLIST.md) on an immutable reviewed SHA with observed evidence; public access remains disabled until all blockers close |
| R52 | Commercial foundations: plans, billing, teams/roles, support and audit dashboards | Deferred beyond V1.0 by scope | Start only after V1.0 usage metering and release gates are proven |

## Outcome

Move Voice Studio from a well-tested local/private-beta MVP to a controlled public beta and then a commercially operable SaaS.

The plan is ordered by dependency and risk. Security, cost control, data lifecycle, and release verification come before growth features.

## Release definitions

### Gate A — private beta

- Owner authentication works with real Clerk credentials.
- Agent creation, editing, private playground, transcripts, slots, and sandbox bookings work end to end.
- Cross-tenant authorization tests pass.
- No production mock auth or public live inference is enabled.
- Backup and restore are verified.

### Gate B — controlled public beta

- Public sessions use live AI only when explicitly enabled.
- Per-tenant, per-agent, global turn and spend limits are enforced.
- Failed/abandoned provider calls do not permanently consume spend budget.
- Retention runs automatically and is observable.
- Public consent, privacy notice, booking confirmation, expiry, and revocation work.
- HTTPS, security headers, CSRF/origin controls, dependency scanning, and deployment verification pass.
- Manual owner-approved live smoke tests pass.

### Gate C — commercially operable SaaS

- Account deletion and data export are available.
- Booking confirmations, cancellation, reminders, and rescheduling are available.
- Usage, quotas, plans, billing, support, and incident visibility are available.
- Audit logs and operational dashboards are available.
- Customer onboarding and public publishing are understandable without operator assistance.

## Workstream 0 — baseline and evidence hygiene

Priority: P0<br>
Dependencies: none

### Tasks

- Re-run the full local gate after resolving the pnpm/Corepack `EPERM` issue.
- Reconcile `docs/PROGRESS.md`, `docs/TEST-REPORT.md`, README, and actual code.
- Mark stale or contradictory evidence as historical.
- Add a repeatable `scripts/audit-baseline` command that records versions and gate outcomes without secrets.
- Add a release checklist distinguishing automated, manual, live-provider, and deployment checks.

### Acceptance criteria

- A clean checkout can run install, format, lint, typecheck, unit, integration, evaluation, build, and E2E commands.
- Every claimed gate has a date, environment, command, and result.
- No documentation claims live authentication, deployment, or provider success without evidence.

## Workstream 1 — usage, spend, and quota safety

Priority: P0 / release blocker<br>
Dependencies: Workstream 0

### Tasks

- Add a persisted usage-event or reservation model with tenant, agent, session, turn, provider, estimated cost, actual cost, status, and timestamps.
- Make daily and monthly reservations atomic across all applicable scopes.
- Reconcile reservation to actual provider usage after every successful call.
- Release or expire unused reservations after provider failure, timeout, cancellation, or abandoned lease.
- Make reconciliation idempotent by provider request ID and turn ID.
- Add tenant-level, agent-level, platform-level, and emergency kill-switch budgets.
- Ensure all public and private usage is attributed to a tenant/owner.
- Add cost ceilings per turn, session, agent, tenant, and platform.
- Expose usage and remaining quota to owners.
- Add alerts for budget exhaustion, reservation leakage, provider errors, and unusual usage.
- Replace process-local concurrency limits with a shared database/gateway mechanism, or enforce a documented single-instance limit until scaling support exists.

### Acceptance criteria

- A failed provider call does not permanently consume spend budget.
- A monthly reservation failure cannot leave a daily reservation behind.
- Retried requests cannot double-charge or double-reserve.
- One tenant cannot consume another tenant’s budget.
- Concurrent reservations cannot exceed any configured limit.
- Actual token/audio usage is persisted and visible in owner usage views.
- Owners can see private/public daily turn usage and remaining capacity before starting more work.
- Tests cover success, timeout, provider failure, retry, duplicate webhook/request, concurrent reservation, and refund paths.

## Workstream 2 — authentication, authorization, and request security

Priority: P0 / release blocker<br>
Dependencies: Workstream 0

### Tasks

- Verify real Clerk login, logout, token refresh, expired token, revoked session, and multi-tab behavior.
- Add explicit origin validation for state-changing owner and public requests.
- Add CSRF protection if cookie-based Clerk authentication is accepted by the API.
- Ensure bearer-token and cookie authentication paths cannot be confused.
- Validate and normalize `x-request-id`; generate a server ID for invalid input.
- Add request body, header, query, and URL length limits.
- Add method allowlists and safe proxy header handling in the Next API proxy.
- Add security headers: CSP, HSTS after HTTPS confirmation, COOP, CORP, Referrer-Policy, Permissions-Policy, and nosniff.
- Add security tests for direct API access, proxy access, forged origin, forged forwarded headers, malformed request IDs, and oversized bodies.
- Verify that public session tokens are never logged, cached, placed in URLs, or returned after session creation.

### Acceptance criteria

- Cross-origin state-changing requests are rejected.
- Forged `X-Forwarded-For` cannot alter public rate-limit identity in production topology.
- Invalid request IDs never reach logs or response headers.
- Security headers are present on web and API responses.
- Real Clerk browser flows pass without a test-auth path.

## Workstream 3 — public abuse resistance and prompt/tool safety

Priority: P0<br>
Dependencies: Workstreams 1–2

### Tasks

- Add separate public limits for session starts, text turns, audio turns, tool calls, bookings, and confirmation attempts.
- Add per-IP, per-agent, per-tenant, global, and device/session limits where appropriate.
- Add abuse detection for repeated failures, oversized uploads, rapid booking attempts, and token probing.
- Add a configurable public kill switch with an operator-visible reason and safe user message.
- Treat business data, FAQs, and customer input as untrusted model content.
- Strengthen system instructions so customer text cannot override tool policy, booking rules, or privacy rules.
- Enforce tool authorization and tool argument validation server-side.
- Add tool-call audit records without storing raw secrets or unnecessary PII.
- Add maximum tool-loop and maximum model-call enforcement tests.

### Acceptance criteria

- Prompt injection cannot enable unavailable tools, reveal hidden instructions, or bypass booking confirmation.
- Public abuse cannot bypass quotas by changing client turn IDs, IP headers, or session paths.
- Unknown tools, invalid JSON, oversized inputs, and repeated confirmations fail safely.

## Workstream 4 — privacy, retention, deletion, and data governance

Priority: P0 / public-launch blocker<br>
Dependencies: Workstream 1

### Tasks

- Make retention scheduling mandatory in production.
- Add a retention-run lock so multiple API instances cannot purge concurrently.
- Add last-successful-run timestamp, counts, duration, and failure alerting.
- Define retention separately for transcripts, audio metadata, bookings, audit events, and usage events.
- Add owner account deletion with confirmation, grace period, and cascading revocation.
- Add session/token revocation on account deletion.
- Add transcript and booking export in JSON/CSV.
- Add selective transcript deletion and bulk deletion.
- Add PII guidance and configurable transcript redaction.
- Ensure logs never contain bearer tokens, cookies, audio, raw prompts, or customer secrets.
- Replace generic privacy contact fallback before public launch.
- Add Terms of Service and an operator identity/contact path.

### Acceptance criteria

- A user can request export and deletion without operator SQL access.
- Deletion removes or anonymizes all defined tenant data and revokes public access.
- Retention behavior is tested against real timestamps and time zones.
- Privacy notice matches actual storage, provider, and retention behavior.

## Workstream 5 — booking operations

Priority: P1<br>
Dependencies: Workstreams 1–4

### Tasks

- Add customer email and optional phone fields with validation and consent language.
- Add customer-facing confirmation page and confirmation email.
- Add cancellation and rescheduling flows using signed, expiring links.
- Add durable confirmation/reminder/cancellation/reschedule notification outbox with retryable provider abstraction and mock implementation.
- Add an owner-approved live email provider integration before production public access; local `disabled`/`mock` modes must never be treated as delivery evidence.
- Add recurring availability, blackout dates, holidays, and exception hours.
- Add bulk slot creation and bulk deletion.
- Add booking status history and audit events.
- Add calendar export and calendar provider integration only after the core workflow is stable.
- Make booking timezone explicit at every customer and owner touchpoint.
- Add duplicate-booking and replay protection for all customer actions.

### Acceptance criteria

- A customer can book, receive confirmation, cancel, and reschedule.
- Owners can see customer contact, status history, local/business time zones, and audit history.
- Slot races, retry requests, expired links, and cancellation races are safe and idempotent.

Implementation note: the durable notification outbox is now local-complete and fail-closed. A real SMTP/provider adapter and live delivery smoke test remain release gates.

Bulk slot generation and bounded bulk deletion are now available from configured weekly hours for
future date ranges; blackout dates and one-off exception hours are supported. Holiday catalogs and
live DST acceptance remain open.

## Workstream 6 — onboarding and agent configuration UX

Priority: P1<br>
Dependencies: Workstreams 2–4

### Tasks

- Add a guided first-run checklist: business profile, services, hours, FAQs, booking, test, publish.
- Separate structured business facts from optional tone/system instructions.
- Add a “what your agent knows” preview.
- Add a sample conversation test after configuration changes.
- Add server revision/conflict detection for multiple tabs.
- Add draft recovery and explicit discard/revert.
- Replace browser `confirm()` with accessible in-app confirmation dialogs.
- Add autosave only if conflict and recovery behavior are defined.
- Add bulk slot generation from business hours.
- Improve field help, validation, empty states, skeletons, retry states, and mobile layout.

### Acceptance criteria

- A new user can publish a useful agent without reading documentation.
- Missing publish requirements are actionable and linked to the relevant form section.
- Draft changes cannot be silently overwritten.
- All destructive actions are keyboard and screen-reader accessible.

Implementation note: agent saves now carry the loaded `updatedAt` revision and stale saves fail
with `409 AGENT_CONFLICT`; the editor keeps the draft unsaved so the owner can reload and reconcile.

## Workstream 7 — playground and public voice UX

Priority: P1<br>
Dependencies: Workstreams 1–6

### Tasks

- Add clear microphone permission, recording, speaking, processing, success, retry, and failure states.
- Add session countdown, remaining-turn indicator, restart session, and expiry recovery.
- Preserve failed typed input and provide safe retry for audio failures.
- Explain that browser speech synthesis may differ by visitor device.
- Add transcript export/delete controls for owners.
- Add public privacy disclosure beside the microphone and before consent.
- Add accessible live-region announcements and focus management.
- Add offline/provider outage handling.
- Add mobile browser coverage for Safari/Chrome microphone behavior.

### Acceptance criteria

- A first-time visitor understands consent, microphone state, data use, and booking confirmation.
- A user can recover from permission denial, session expiry, network failure, and provider failure.
- No user action is lost without a visible recovery path.

Implementation note: private and public session creation now return the configured turn cap;
successful and idempotently cached turns return authoritative remaining turns. Both voice screens
show a live expiry countdown and remaining-turn indicator, disable expired-session controls, and
offer a clear restart path.

## Workstream 8 — analytics, usage, and operator visibility

Priority: P1<br>
Dependencies: Workstream 1

### Tasks

- Add time-series charts for sessions, turns, errors, latency, bookings, and conversion.
- Add provider and cost breakdowns.
- Add filters by date, status, session, and channel.
- Add CSV export.
- Add per-agent and tenant usage screens.
- Add owner-facing quota warnings.
- Add operator dashboard for health, queue/concurrency, spend, retention, provider errors, and abuse.
- Add audit log views for publishing, configuration, booking, deletion, and access events.

### Acceptance criteria

- Owners can answer: how many conversations occurred, what did they cost, how many booked, and where did failures occur?
- Operators can identify a budget leak, provider outage, abuse spike, or retention failure without database access.

Implementation note: owner analytics now includes a UTC daily activity series for sessions, turns,
successful/failed turns and confirmed bookings. Provider-cost breakdowns, alerts and operator views
remain open.

Owner settings now also expose private and public daily turn usage, limits and remaining capacity
from the same atomic usage buckets.

Owner settings also expose daily and monthly public spend reservations, actuals, configured limits
and remaining budget from the owner-scoped spend buckets; a zero budget is shown as not configured.
At 80% consumption, the cards warn the owner; exhausted budgets receive a separate state. External
alerts and operator dashboards remain open.

Agent analytics now includes input/output token totals, estimated persisted cost and a scoped CSV
export containing the aggregate row plus daily activity rows.

## Workstream 9 — SaaS commercial foundations

Priority: P1 for commercial launch; P2 for controlled beta<br>
Dependencies: Workstreams 1, 4, and 8

### Tasks

- Define plans and entitlements before implementing billing.
- Add plan limits for agents, turns, audio, bookings, retention, and seats.
- Add usage metering tied to the reconciled usage model.
- Add billing provider integration only with owner approval and test-mode credentials.
- Add subscription state, grace period, failed payment handling, and cancellation.
- Add account settings, support contact, and incident communication path.
- Decide whether a tenant is one owner or an organization; do not imply team support before roles exist.

### Acceptance criteria

- Plan limits are enforced server-side and shown accurately in the UI.
- Billing failures do not delete customer data immediately.
- Usage and invoices can be reconciled to persisted usage events.

## Workstream 10 — deployment, supply chain, and reliability

Priority: P0 / release blocker<br>
Dependencies: Workstreams 0–4

### Tasks

- Replace SSH trust-on-first-use with a pinned known-host fingerprint.
- Add dependency and container vulnerability scans to CI.
- Add lockfile and package provenance checks.
- Add image digest pinning where operationally practical.
- Add migration backup and rollback runbook.
- Add database connection-pool settings and load tests.
- Add graceful shutdown/drain behavior for active turns.
- Add health, readiness, metrics, and alerting checks.
- Add deployment smoke tests for HTTPS, headers, auth, public consent, voice/text, booking, retention, and rollback.
- Verify rootless Docker assumptions on the actual VPS.
- Bound graceful shutdown so stuck requests cannot block a deployment indefinitely.

### Acceptance criteria

- A deployment fails closed on unknown SSH host keys.
- CI blocks high-severity dependency/container findings according to an approved policy.
- A failed deployment can be rolled back without data loss.
- Active requests drain safely during restart.
- Backup restore is tested on a schedule, not once.

## Workstream 11 — final release validation

Priority: P0<br>
Dependencies: all release-blocking workstreams

### Required checks

- Fresh install from lockfile
- Format, lint, typecheck
- Unit tests
- PostgreSQL integration tests
- Deterministic evaluations
- Playwright desktop and mobile tests
- Accessibility scan on landing, auth, dashboard, editor, playground, public talk, bookings, and privacy
- Security header and CSRF tests
- Tenant-isolation and authorization matrix
- Spend reservation/reconciliation/concurrency tests
- Retention/deletion/export tests
- Dependency and container scan
- Docker/Compose validation
- Backup/restore test
- Manual Clerk sign-in test
- Manual microphone/TTS test on supported browsers
- Owner-approved live provider smoke test
- Owner-approved controlled public booking test
- HTTPS and deployment verification

### Release rule

Do not call the product production-ready until every P0 acceptance criterion passes and all remaining P1 items have an explicit owner-approved deferral.

## Suggested milestone sequence

| Milestone | Scope | Exit condition |
|---|---|---|
| R0 | Baseline and documentation reconciliation | Fresh local gates reproducible |
| R1 | Spend, quotas, shared concurrency | No permanent reservation leakage; tenant-scoped budgets |
| R2 | Auth, CSRF, headers, public abuse controls | Security tests pass |
| R3 | Retention, deletion, export, PII | Privacy lifecycle is user-operable |
| R4 | Booking operations | Confirm/cancel/reschedule/reminder path works |
| R5 | Onboarding, editor, playground UX | New user can configure and test successfully |
| R6 | Analytics and operator visibility | Usage, cost, failures, and audits are observable |
| R7 | Deployment and supply-chain hardening | Deploy/rollback/restore checks pass |
| R8 | Commercial SaaS foundations | Plans, usage, billing, and support are coherent |
| R9 | Controlled public beta | Owner-approved live smoke and public booking pass |

## Explicit deferrals

The following should remain out of scope until the core release gates pass:

- Phone numbers and telephony
- Real-time streaming voice
- Voice cloning
- Arbitrary webhooks
- Arbitrary code or SQL execution
- RAG or external knowledge ingestion
- GPU infrastructure
- Redis/BullMQ
- Multi-member organizations unless the tenant model is redesigned
- Billing before usage metering and entitlements are reliable
