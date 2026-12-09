# 09 — Security, privacy, abuse and spend controls

## Threat model
| Threat | Required control |
|---|---|
| Cross-tenant IDOR | Server owner scope on every route, 404 foreign resource; session scoped tokens, integration tests |
| Public quota abuse | Global kill switch, IP/agent/session limits, shared DB counters, concurrency and spend reservation |
| Prompt injection | Platform instructions, strict allowlist, server argument validation and confirmation, no arbitrary actions |
| Double booking | DB partial unique index, transaction, offer/session checks, idempotency |
| Provider key exposure | Backend env only, redacted logs, no NEXT_PUBLIC secret, least privilege project keys |
| Upload exhaustion | Nginx cap, bounded multipart, size/duration/type validation, timeout, concurrency semaphore |
| XSS/CSRF | React escaped text, no raw HTML, same-origin Bearer endpoints, strict CORS/origin checks, CSP compatible with Clerk |
| Token theft | TLS, 256-bit opaque token, SHA-256 hash at rest, short expiry, no URLs or logs |
| Stale workers | Turn lease, conditional writes and execution deadline; revoke recheck |
| Sensitive data | Minimal fields, explicit notice, restricted logs, retention/deletion, backup controls |

No real medical, payment, identity or confidential customer data in V1 demo. Explain third-party processing and browser speech limitations, provider retention varies; OpenAI `store:false` does not guarantee zero retention. Groq and Clerk terms must be reviewed before real customer data. Use fictional business. Visitor consent record includes notice version (add `noticeVersion` to Session), timestamp; owner privacy page explains sharing, deletion and booking retention. No raw audio stored by app; temporary validation file only if required, deleted in finally. No raw input/output in application logs. ToolExecution safeArguments omit customer name, safeResult omit personal info. Turn text intentionally stored in scoped database; do not pretend it's anonymous. Purge expired transcripts 30 days default; keep bookings separately max 90 days default, configurable; confirm data policy before launch. Encrypted backups may retain deleted rows until rotation (7 daily backups default). Owner export/deletion is available through `/me/export` and `DELETE /me`; external Clerk identity deletion remains separate. Logs 7 days, no IP plaintext (HMAC with dedicated secret for rate buckets, rotate per retention schedule). Public appointment-management actions are separately capped per IP to slow token probing and replay abuse.

## Authoritative limits
Defaults in 12. 5 active agents/owner; 5min session; 20 turns/session; 30s recording; 5MiB audio; 1 in-flight turn/session; 3 tools and 4 LLM calls/turn; 35s turn deadline; 45s lease. Public rate limits per hashed IP 5 starts/10min, 20 turns/day; per agent 100 turns/day, owner private 100 turns/day, global 300 turns/day. Global concurrent turns 4 on single API process (reduce to VPS capacity). DB fixed UTC windows; reserve counters atomically at start, duplicate requests do not consume twice. Rate starts separately; rejected/failed attempts may count for anti-abuse. Public anonymous IP limits imperfect for shared networks; no fingerprinting. Trust proxy only from known Nginx network; Nginx overwrites forwarding headers; do not trust raw client X-Forwarded-For. No public API if DB counters unavailable (fail closed).

## Cost budget
Default `AI_MODE=mock`, `PUBLIC_ENABLED=false`, `ALLOW_LIVE_AI=false`. Live requires explicit owner approval, model + current input/output prices, per-day and per-month budget in integer USD micros, per-turn upper bound. Default live budgets zero (deny). Proposed first testing budget $1/day, $5/month only if owner approves. Groq free quota is limited and not a guaranteed allowance; no auto paid fallback. OpenAI key access not equivalent to free usage. Use provider project limits and billing alerts/hard spend limit if available; verify actual dashboard configuration. Never rely only on app counters to cap provider spend.

For each live turn reserve conservative cost across max 4 model requests, input ceiling (6k tokens/request plus tool/continuation overhead; enforce actual max input 8k/request), output ceiling 256/request (includes reasoning if applicable), STT rounded/billed duration and any approved retry. `ceil(inputTokens*inputPriceMicrosPerMillion/1_000_000) + ceil(outputTokens*outputPriceMicrosPerMillion/1_000_000)` USD micros; use integer/fixed decimal math, no float money accounting. Reserve max estimated USD micros in day and month UsageBuckets under locks. If budget insufficient return 429 without provider call. At success reconcile reservation with reported usage + STT estimate (keep conservative if unknown); if actual exceeds reservation, record and block subsequent turns until review. On ambiguous failure keep reservation as charged; no refund unless known no provider request. Maintain separate estimated usage vs invoice, never promise exact costs. Model-specific pricing may differ for cached tokens/audio/reasoning; use conservative noncached rates. Document actual price sources and date before enabling live. Disable SDK auto retries and no implicit provider fallback.

Retention purges use a PostgreSQL transaction advisory lock so separate API instances cannot delete the same lifecycle data concurrently. The scheduler also suppresses overlapping ticks within one process.

## Security release checklist
No secrets in git/images/client bundle; secret rotation procedure; auth tests; public abuse tests; DB backup restore; HTTPS; CSP and headers tested; max body/timeouts configured; logs redacted; owner has kill switch; live budgets set and approved; current provider terms reviewed. No public production deployment until checklist signed off.
