# Voice Studio security and SaaS gap audit

Date: 2026-12-09<br>
Scope: repository review, deterministic tests, local type/build gates, and deployment/configuration review.<br>
Status: remediation implemented locally; production readiness is not claimed.

## Severity summary

| Severity | Finding | Current state | Evidence / next gate |
|---|---|---|---|
| Critical | A production test-auth path or mock public inference could expose tenant data or spend | Mitigated in configuration validation; production rejects test auth and mock public mode | `apps/api/test/config.test.ts`; owner-approved live Clerk/provider smoke still required |
| Critical | Cross-tenant owner access or public-token impersonation | Mitigated by owner-scoped repositories, private/public route separation, and 404-for-foreign-resource behavior | API integration matrix exists but is blocked locally by missing PostgreSQL on `localhost:5435` |
| High | Provider spend could leak through retries, failures, timeouts, partial multi-scope writes, duplicate requests, or actual usage above an estimate | Multi-scope reservations/settlements are atomic; reservations cover the engine's four-call LLM ceiling; actual token spend is no longer clamped to the reservation; pre-provider failures release while ambiguous post-attempt failures settle conservatively as actual spend | Unit tests cover over-estimate actual cost, quota SQL including actual spend, and failed provider-attempt settlement; PostgreSQL integration, live provider accounting and alerting remain unverified |
| High | Public appointment bearer tokens could be probed or replayed without a separate action budget | Mitigated with expiring HMAC tokens, no URL placement, and atomic per-IP management-action quotas | `PUBLIC_APPOINTMENT_ACTIONS_PER_10MIN`; integration test requires PostgreSQL |
| High | Retention could run concurrently across API instances or be interrupted by shutdown | Mitigated with a PostgreSQL transaction advisory lock; shutdown now waits for active retention and notification jobs within its bounded drain | Scheduler tests pass; production scheduler/alerting still needs live operational verification |
| High | Account data could be inaccessible to the owner or deletion could require operator SQL | Mitigated with JSON/CSV export and account deletion endpoints | Live Clerk identity lifecycle remains separate and requires owner policy approval |
| High | Cross-origin state changes, unsafe proxy identity, malformed request IDs, and missing security headers | Mitigated with origin checks, trusted proxy configuration, request-ID normalization, direct API CSP, Next route headers, and Nginx headers | API header tests and Next build manifest pass; HTTPS, live Clerk CSP compatibility, and actual proxy topology require deployment verification |
| High | Deployment SSH trust-on-first-use could target the wrong host | Mitigated by requiring pinned `DEPLOY_KNOWN_HOSTS` and strict host-key checking | VPS deployment has not been run |
| High | Dependency vulnerabilities could enter CI unnoticed | CI now runs `pnpm audit --audit-level high` after frozen-lockfile install | Local pnpm/Corepack check is blocked by Windows `EPERM`; CI must be observed once enabled |
| Medium | Global turn concurrency is process-local | Explicitly limited to the documented single-API-instance topology; do not scale replicas until a shared limiter/gateway exists | Deployment/runbook constraint; shared multi-instance limiter remains planned |
| Medium | Booking operations lacked customer recovery and operational visibility | Booking contact capture, calendar export, cancellation, rescheduling, append-only status history and customer timezone persistence are implemented | Email delivery and reminders remain open |
| Medium | Slot setup required repetitive one-at-a-time creation and could encourage incomplete availability | Bounded bulk generation and deletion derive future 30-minute slots from owner-configured weekly hours, apply tenant-scoped blackout/exception hours, skip duplicates atomically, and preserve booked/referenced slots during deletion | Holiday catalogs and live timezone/DST acceptance remain open |
| High | Booking confirmations/reminders could be lost on process restart or duplicate across workers | Durable outbox uses transactional enqueue, dedupe keys, row-lock claims, five-minute claim leases, claim-token fencing, bounded retry recovery and cancellation of stale reminders | Delivery is at-least-once across an external-send/process-crash boundary; live provider adapter, monitoring and end-to-end email smoke remain release gates |
| Medium | Transcript or customer text in CSV exports could execute as a spreadsheet formula | Shared CSV serialization neutralizes formula-leading strings for owner-data and analytics exports while preserving numeric cells | Sanitizer unit tests cover formula prefixes, leading whitespace and quote escaping |
| Medium | Owners lacked cost visibility and usable destructive-action UX | Usage/spend panel, active daily/monthly public spend remaining with 80% and exhausted warnings, accessible in-page confirmations, daily activity analytics, persisted token/cost aggregates and CSV export are implemented | Provider-cost breakdowns, external alerts, operator dashboards and audit-log views remain open |
| Medium | Session limits and expiry were enforced but not visible to users | Session creation returns the configured turn cap; turn responses return authoritative remaining turns; private/public voice UIs show a live expiry countdown, become inactive at expiry, and offer a restart path | Manual browser acceptance remains external |
| Medium | Multiple editor tabs could silently overwrite newer agent configuration | Agent updates now use conditional `updatedAt` revisions and return `AGENT_CONFLICT` on stale writes | Browser multi-tab/manual acceptance still needs execution in the live Clerk environment |
| Medium | Privacy notice/provider disclosures cannot be fully verified without live provider and policy decisions | Public notice now discloses booking data before consent; production public mode fails closed unless a valid email or HTTPS privacy contact is configured | Operator identity/contact, actual provider list and legal terms still require owner configuration and review before launch |
| Low | Browser confirmation dialogs were inconsistent and inaccessible | All `window.confirm()` calls removed from web source | `rg "window\\.confirm" apps/web/src` returns no matches |

## Release blockers still requiring external state

1. Start an isolated PostgreSQL test database on the documented port and run the complete integration/evaluation/E2E suite.
2. Resolve the local Corepack/pnpm `EPERM` issue or run the clean-install gate in CI.
3. Perform owner-approved Clerk login, provider pricing, microphone/TTS, controlled public booking and quota smoke tests.
4. Validate HTTPS, the real Nginx trusted-proxy topology, pinned SSH host keys, migrations, backup restore and rollback on the target environment.
5. Replace the placeholder privacy contact and approve retention/provider/legal language.

Latest local baseline (`node scripts/audit-baseline.mjs --gates`, 2026-12-09): 14 passed, 1 failed, 3 skipped. Format/lint, all five workspace typechecks and all four unit suites passed. The only failure was `pnpm.cmd --version` due to the local Windows package-manager bootstrap `EPERM`; build was consequently skipped, and integration/evaluation/E2E were skipped because they require an isolated PostgreSQL database and browser/service setup. Live/deployment gates were not part of this baseline run.

## Deliberate scope boundaries

Phone numbers/telephony, real-time streaming voice, voice cloning, arbitrary webhooks or code/SQL,
RAG, GPU infrastructure, Redis/BullMQ, multi-member organizations and billing remain deferred until
the core release gates and usage metering are proven.
