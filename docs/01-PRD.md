# 01 — Product requirements document

## 1. Problem and target audience
Small service businesses repeatedly answer the same questions and manually manage appointments. Give the owner a lightweight no-code voice receptionist for a website/shareable link. The first target is a **fictional service business (e.g. salon/studio)** for demos; the architecture can later support clinics, but V1 is not a medical product and must not collect health information or provide medical advice. The builder is not a marketplace or a telephony platform.

## 2. Personas and jobs
- Owner: sign in, configure business name/hours/FAQ and voice, add appointment slots, preview agent, publish or revoke a link, inspect conversations and bookings.
- Visitor: open link without sign-in, see AI/transcription notice, explicitly consent, talk via microphone (or text fallback), request available slots, confirm an appointment, end session.
- Operator (developer): monitor usage and errors, control launch and spend, restore data, disable public access. No admin UI required in V1; use secured configuration and documented operational procedures.

## 3. Product journey
Owner signs in → creates draft from receptionist template → configures business facts and timezone → adds fixed appointment slots → tests private playground → publishes immutable configuration snapshot → shares `/talk/:slug` → visitor consents and starts → voice turn → assistant may call safe tools → explicit confirmation → booking persisted → owner views session and booking. Owner unpublishes to block new public requests. Edits are draft until republish; existing sessions keep their snapshot except that revocation immediately blocks further public work.

## 4. Requirements and acceptance criteria
| ID | Priority | Requirement | Acceptance check |
|---|---|---|---|
| P01 | MUST | Google sign-in via Clerk | Authenticated owner reaches dashboard; unauthenticated owner API returns 401; owner B cannot read A resources. |
| P02 | MUST | Agent CRUD | Create/edit/list/archive up to 5 active agents; validate title, instructions and timezone; archived agents cannot start sessions. |
| P03 | MUST | Business profile and FAQ | Configure name, opening information, contact/display info, up to 20 FAQ entries; no unsupported facts presented as confirmed. |
| P04 | MUST | Private playground | Start/stop session, record up to 30 seconds, view transcription/reply, play TTS; text fallback works. |
| P05 | MUST | Conversation memory | Follow-up references last turn; context is isolated and bounded; session snapshots survive later edits. |
| P06 | MUST | History | Owner sees paginated session summaries and transcript, status, duration, metrics; can delete transcript and session. |
| P07 | MUST | Appointment slots | Owner adds future, non-overlapping fixed 30-min slots, lists availability, removes only unbooked slots; timezone handled. |
| P08 | MUST | Tool-mediated booking | Availability check produces offer; visitor sees exact details, confirms via trusted UI; same slot cannot be booked twice. |
| P09 | MUST | Publish link | Opaque slug resolves only a published agent; owner can revoke/unpublish; public response exposes only display config. |
| P10 | MUST | Public session controls | Consent required, opaque session token scoped to session, expiry, quotas, IP-based abuse controls, global off switch. |
| P11 | MUST | Reliability | Explicit error states, bounded provider calls, one in-flight turn per session, duplicate requests do not rerun side effects. |
| P12 | MUST | Analytics | Owner sees session counts, successful turns, booking counts, error rate, backend latency p50/p95; empty state works. |
| P13 | MUST | Testing and evals | Deterministic tests run without API keys; booking concurrency, unauthorized access and tool injection covered. |
| P14 | MUST | Privacy | Clear AI disclosure/consent, raw audio not retained by app, 30-day transcript retention default, deletion and scrubbed logs. |
| P15 | SHOULD | Voice choice | Use voices available on device; preferred voice/language fallback if absent; no claim all browsers sound alike. |
| P16 | SHOULD | Accessibility | Keyboard controls, visible text, status announcement, reduced motion and text-only fallback. |
| P17 | MUST | Spend gates | Mock default; explicitly configure live providers, budget and quotas; public disabled until approved. |
| P18 | MUST | Deployment readiness | HTTPS, health checks, backup/restore runbook, tested rollback plan; production smoke tests approved separately. |

## 5. Non-goals
No telephony, outbound calls, WhatsApp, voice cloning, custom voices, arbitrary agent code, arbitrary HTTP integrations, document RAG, payment processing, team invites, marketplace, native apps or live speech interruptions. Do not claim clinical/privacy-regulatory compliance. No general conversational agent with unlimited tool access.

## 6. Default limits and experience
English-first; configurable IANA timezone (default Asia/Kolkata). 30s recording, 5 MiB upload, 5min session, 20 accepted turns/session, max 3 function calls/turn and 4 LLM requests/turn. Short spoken replies (~1–3 sentences); default output cap 256 tokens, may require model-specific configuration. Users see text as soon as response arrives. Backend warm-turn goal p95 <= 3s for no-tool turns, target not guarantee. On slow response show progress, timeout and recover. See 09 for quota policy and 12 for authoritative config defaults.

## 7. Success and release
Track actual owner creation-to-test completion, visitor successful turn rate, booking task success, duplicate bookings (must be zero), time-to-first-audio and p95 backend latency, estimated cost per completed session. V1 beta success is a reproducible end-to-end demo and passed gates, not paid users or a guaranteed market fit. No release until P01–P18 MUST checks pass or are explicitly scoped out by owner in a documented decision.
