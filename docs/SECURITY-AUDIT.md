# Voice Studio security and SaaS gap audit

Date: 2026-12-17<br>
Scope: repository review, deterministic tests, local type/build gates, and deployment/configuration review.<br>
Status: remediation implemented locally; production readiness is not claimed.

## Severity summary

| Severity | Finding | Current state | Evidence / next gate |
|---|---|---|---|
| Critical | A production test-auth path or mock public inference could expose tenant data or spend | Mitigated in configuration validation; production rejects test auth and mock public mode | `apps/api/test/config.test.ts`; owner-approved live Clerk/provider smoke still required |
| Medium | Model input preflight used a byte estimate that could diverge from model token counts | The OpenAI adapter now tokenizes the complete serialized request in bounded chunks with the mapped model-family tokenizer and formatting reserves; unknown model families require an explicit mapping | Voice-engine tests cover model mapping, mismatch rejection, large repeated-character input, literal special-token text, and oversized continuations; compare local estimates with provider-reported usage in approved staging |
| Critical | Cross-tenant owner access or public-token impersonation | Mitigated by owner-scoped repositories, private/public route separation, and 404-for-foreign-resource behavior | API integration matrix exists but is blocked locally by missing PostgreSQL on `localhost:5435` |
| High | Provider spend could leak through retries, failures, timeouts, partial multi-scope writes, duplicate requests, or actual usage above an estimate | Private and public live turns now share durable, idempotent reservations across platform and owner daily/monthly budgets; reservations cover the four-call LLM ceiling; pre-provider failures release, ambiguous provider failures settle conservatively, and actual token spend is not clamped | API/web type checks, lint and focused spend tests pass; a PostgreSQL concurrency test is added but not run because `TEST_DATABASE_URL` is absent; live provider accounting and alerting remain unverified |
| High | Public appointment bearer tokens could be probed or replayed without a separate action budget | Mitigated with expiring HMAC tokens, no URL placement, and atomic per-IP management-action quotas | `PUBLIC_APPOINTMENT_ACTIONS_PER_10MIN`; integration test requires PostgreSQL |
| High | Retention could run concurrently across API instances or be interrupted by shutdown | Mitigated with a PostgreSQL transaction advisory lock; shutdown now waits for active retention and notification jobs within its bounded drain | Scheduler tests pass and emits structured `retention_run_failed`; alert routing and production scheduler verification remain |
| High | Application data could remain after an owner is removed from the identity provider | Added a signature-verified, idempotent Clerk `user.deleted` webhook; the deletion transaction removes appointments and booking offers before referenced slots, cascades workspace data, clears owner/agent usage scopes, and keeps only platform-wide spend totals | Real Clerk deletion/replay and the PostgreSQL deletion/tenant matrix require staging credentials/database; account merge events are unsupported and must remain disabled |
| High | Cross-origin state changes, unsafe proxy identity, malformed request IDs, and missing security headers | Mitigated with origin checks, trusted proxy configuration, request-ID normalization, direct API CSP, Next route headers, and Nginx headers | API header tests and Next build manifest pass; HTTPS, live Clerk CSP compatibility, and actual proxy topology require deployment verification |
| High | Deployment SSH trust-on-first-use could target the wrong host | Mitigated by requiring pinned `DEPLOY_KNOWN_HOSTS` and strict host-key checking | VPS deployment has not been run |
| High | Dependency or container vulnerabilities and mutable image inputs could enter CI unnoticed | CI pins runtime and PostgreSQL images by digest, pins action commits, runs `pnpm audit`, and scans immutable OCI outputs with Trivy for fixed critical/high findings while generating SBOM/provenance | The OCI scan has not run locally because Docker Desktop's Linux engine is unavailable; first CI run must verify image builds/scans and inspect findings |
| Medium | Global turn concurrency is process-local | Explicitly limited to the documented single-API-instance topology; unit and PostgreSQL integration cases assert rejection and capacity recovery; do not scale replicas until a shared limiter/gateway exists | Local unit tests can run; PostgreSQL concurrency recovery and sized staging load/soak measurements remain pending |
| High | A successful main-branch CI run could trigger production deployment without a release decision | Removed the automatic `workflow_run` deploy trigger; production deployment is manual and remains gated by the protected environment | Confirm repository environment reviewers and perform a reviewed staging deployment before any production use |
| Medium | Booking operations lacked customer recovery and operational visibility | Booking contact capture, calendar export, cancellation, rescheduling, append-only status history, customer timezone persistence, and a local SMTP adapter are implemented | Owner-selected SMTP credentials, live delivery smoke and external alert routing remain |
| Medium | Slot setup required repetitive one-at-a-time creation and could encourage incomplete availability | Bounded bulk generation and deletion derive future 30-minute slots from owner-configured weekly hours, apply tenant-scoped blackout/exception hours, skip duplicates atomically, and preserve booked/referenced slots during deletion | Holiday catalogs and live timezone/DST acceptance remain open |
| High | Booking confirmations/reminders could be lost on process restart or duplicate across workers | Durable outbox uses transactional enqueue, dedupe keys, row-lock claims, five-minute claim leases, claim-token fencing, bounded retry recovery, sanitized failures, SMTP delivery and a status command | Delivery is at-least-once across an external-send/process-crash boundary; live SMTP smoke and external alert routing remain release gates |
| Medium | Transcript or customer text in CSV exports could execute as a spreadsheet formula | Shared CSV serialization neutralizes formula-leading strings for owner-data and analytics exports while preserving numeric cells | Sanitizer unit tests cover formula prefixes, leading whitespace and quote escaping |
| Medium | Owners lacked cost visibility and usable destructive-action UX | Usage/spend panel, active daily/monthly public spend remaining with 80% and exhausted warnings, accessible in-page confirmations, daily activity analytics, persisted token/cost aggregates and CSV export are implemented | Provider-cost breakdowns, external alerts, operator dashboards and audit-log views remain open |
| Medium | Session limits and expiry were enforced but not visible to users | Session creation returns the configured turn cap; turn responses return authoritative remaining turns; private/public voice UIs show a live expiry countdown, become inactive at expiry, and offer a restart path | Manual browser acceptance remains external |
| Medium | Multiple editor tabs could silently overwrite newer agent configuration | Agent updates now use conditional `updatedAt` revisions and return `AGENT_CONFLICT` on stale writes | Browser multi-tab/manual acceptance still needs execution in the live Clerk environment |
| High | Privacy disclosures, retention policy, backup lifetime, and incident responsibility were template-only | Notice v2 names current processing providers and displays configured operator/contact/retention; production public mode fails closed without operator identity and contact; owner decisions and incident assignments are listed in `docs/PRIVACY-REVIEW.md` | Owner must approve provider/legal text, actual identity and contact, backup/log retention, incident owners and request process; deployment backup system and restore test are not configured |
| Medium | Clerk account merges can emit deletion events and move an identity's records | Merge behavior is explicitly unsupported; runbook requires merge operations stay disabled until tenant data and spend history can be migrated safely | Verify Clerk dashboard policy and keep merge disabled in staging/production |
| Low | Browser confirmation dialogs were inconsistent and inaccessible | All `window.confirm()` calls removed from web source | `rg "window\\.confirm" apps/web/src` returns no matches |

## Release blockers still requiring external state

1. Start an isolated PostgreSQL test database on the documented port and run the complete integration/evaluation/E2E suite.
2. Run the clean-install gate with pinned pnpm 10.32.1 in CI; this sandbox's pnpm bootstrap may require elevated package-cache access.
3. Perform owner-approved Clerk login, provider pricing, microphone/TTS, controlled public booking and quota smoke tests.
4. Validate HTTPS, the real Nginx trusted-proxy topology, pinned SSH host keys, migrations, backup restore and rollback on the target environment.
5. Replace the placeholder privacy contact and approve retention/provider/legal language.

Latest local baseline (`node scripts/audit-baseline.mjs --gates`, 2026-12-09): 14 passed, 1 failed, 3 skipped. Format/lint, all five workspace typechecks and all four unit suites passed. The only failure was `pnpm.cmd --version` due to the local Windows package-manager bootstrap `EPERM`; build was consequently skipped, and integration/evaluation/E2E were skipped because they require an isolated PostgreSQL database and browser/service setup. Live/deployment gates were not part of this baseline run.

## Deliberate scope boundaries

Phone numbers/telephony, real-time streaming voice, voice cloning, arbitrary webhooks or code/SQL,
RAG, GPU infrastructure, Redis/BullMQ, multi-member organizations and billing remain deferred until
the core release gates and usage metering are proven.

## Follow-up — Docker build-context secret exposure (2026-12-17)

The production Compose env file path (`infra/env/api.env`) was not excluded by the original
`.dockerignore`, while the API Dockerfile copied the full build context into its runtime image. The
working-tree remediation now excludes dotenv files and unrelated demo/staging folders, adds an API
image build assertion, and adds a CI sentinel-image check. The local Docker daemon was unavailable,
so image contents have not yet been verified locally; the CI check remains pending.

## Follow-up — private and public spend attribution (2026-12-17)

Live turns now reserve platform and mode-specific owner budgets before inference. Durable reservation
rows retain the exact budget scopes for idempotent settle/release and stale recovery. Successful and
ambiguous failed turns persist estimated cost, and Settings displays private and public daily/monthly
spend. Local unit tests pass; the new concurrent PostgreSQL reservation test awaits an isolated test
database. Pricing accuracy for real providers, external alerts, and CI execution remain open.

## Follow-up — audio validation and request cancellation (2026-12-17)

Owner and public uploads now require supported magic bytes matching declared MIME and a finite
parsed duration within the server limit. Browser turn fetches abort on end/unmount, the API maps
request disconnects into provider signals, and stale results are ignored. Focused unit/build gates
pass; database-backed route checks and browser-produced audio coverage await the isolated test and
browser environments.

## Follow-up — SMTP delivery and operational signals (2026-12-17)

The API now has a vendor-neutral Nodemailer SMTP adapter (pinned dependency), fail-closed SMTP
configuration, TLS/STARTTLS enforcement, sanitized delivery error classes, structured error events
for notification and retention failures, and a read-only CLI status report that omits recipients.
Live SMTP delivery, owner credentials, and routing those events to an alert destination remain
owner-controlled release checks.
