# 05 — HTTP API contracts

Base `/api/v1`; JSON UTF-8 unless noted. Owner requests carry Clerk session Bearer token; API verifies with Clerk middleware and `getAuth`, maps clerkId to User via idempotent upsert. Public sessions use separate opaque Bearer tokens (32 random bytes base64url, hash at rest); never accept owner IDs from clients. Public access must be enabled by global switch and current agent published/not archived. Same origin only. No token in URL or logs.

## Common conventions
Success `{data: ...}`; list `{data:[...],page:{nextCursor:string|null}}`; error `{error:{code:string,message:string,requestId:string,retryAfterSeconds?:number}}`. UUID identifiers; ISO UTC datetimes; JSON numbers for milliseconds and tokens, decimal strings for bigint cost values. Cursor encodes stable ordered `(createdAt,id)`; default limit 20 max 100. Return 201 created, 200 read/update, 204 delete. Errors: 400 INVALID_INPUT, 401 UNAUTHENTICATED, 403 PUBLIC_DISABLED or CONSENT_REQUIRED, 404 NOT_FOUND (including foreign tenant), 409 CONFLICT/TURN_IN_PROGRESS/SLOT_UNAVAILABLE/OFFER_EXPIRED, 410 SESSION_EXPIRED, 413 AUDIO_TOO_LARGE, 415 UNSUPPORTED_AUDIO, 422 NO_SPEECH, 429 RATE_LIMIT/QUOTA_EXCEEDED, 502 PROVIDER_ERROR, 503 SERVICE_UNAVAILABLE, 504 TURN_TIMEOUT. Use Retry-After where applicable. Never expose raw provider error or stack trace.

## Owner endpoints
| Method/path | Body / query | Result |
|---|---|---|
| GET /me | — | `{id}` |
| GET /agents | cursor,limit | AgentSummary[] |
| POST /agents | `{name,config}` | AgentDetail |
| GET /agents/:agentId | — | AgentDetail |
| PATCH /agents/:agentId | `{name?,config?}` (full replacement config if provided) | AgentDetail |
| DELETE /agents/:agentId | — | archive, revoke, 204 |
| POST /agents/:agentId/publish | — | `{slug,url,publishedRevision}` |
| POST /agents/:agentId/unpublish | — | 204; revoke sessions |
| GET /agents/:agentId/slots | from,to,cursor,limit | Slot[] with availability |
| POST /agents/:agentId/slots | `{startsAt}` | Slot (endsAt derived +30 min) |
| DELETE /agents/:agentId/slots/:slotId | — | 204 only if unreferenced |
| GET /agents/:agentId/appointments | cursor,limit,status | Appointment[] |
| POST /agents/:agentId/appointments/:id/cancel | — | Appointment (idempotent) |
| DELETE /agents/:agentId/appointments/:id | — | 204 only cancelled; verify reference cleanup |
| GET /agents/:agentId/sessions | cursor,limit,mode,status | SessionSummary[] |
| GET /sessions/:sessionId | — | owner SessionDetail incl. turns, booking events, safe tool traces |
| DELETE /sessions/:sessionId | — | 204; revoke then delete session content |
| GET /agents/:agentId/analytics | from,to (max 90 days) | aggregate metrics |
| POST /agents/:agentId/sessions | `{consent:true}` | `{sessionId,expiresAt,status}` PRIVATE |

AgentSummary `{id,name,published:boolean,publicSlug:string|null,updatedAt}`. AgentDetail adds `draftConfig,publishedRevision,publishedAt`. Config defined in 04; validate businessName 1–80 chars, systemPrompt max 2000, openingInfo/contactInfo max 500 each, FAQs <=20 (question <=200, answer <=500), language `en` initially, timezone valid IANA, voicePreference nullable string max 200. `name` 1–80. Reject unknown fields. Public slug random 128-bit minimum. Publish copies draft and displayName; republish increments revision; unpublish revokes all active public sessions and clears slug (next publish rotates). Require live/public gate to publish; in test allow mock with test config only. Private sessions cannot publish or mutate real appointments: see 07 for sandbox behavior.

## Visitor endpoints
| Method/path | Input | Output |
|---|---|---|
| GET /public/agents/:slug | — | `{displayName,businessName,language,voicePreference,bookingEnabled,noticeVersion}` only |
| POST /public/agents/:slug/sessions | `{consent:true,noticeVersion:"1"}` | `{sessionId,sessionToken,expiresAt,status}` |
| POST /sessions/:sessionId/turns | owner Bearer for private, scoped Bearer for public; see below | TurnResult |
| POST /sessions/:sessionId/offers/:offerId/confirm | `{confirmed:true}` | booking receipt |
| POST /sessions/:sessionId/offers/:offerId/decline | empty | 204 |
| POST /sessions/:sessionId/end | empty | 204; idempotent |

Session access: private owner only; public token hash matches session, expiry and agent status verified; owner can inspect history using owner GET but cannot impersonate a visitor by using owner token on visitor turn routes. Revocation checked at reservation, before every side effect and before final delivery. Token stored only in memory (refresh starts a new session); no third-party tracking. Public endpoint does not return private system prompt, history, config, token hash or other tenant data.

## Turn submission
Audio: multipart fields `audio` (one file), `clientTurnId` (UUID). Text fallback: JSON `{clientTurnId,text}` with 1–1000 characters. Max 5 MiB, max 30 seconds, allow webm/opus, ogg/opus, mp4/aac, wav when STT supports format; inspect bytes and decoded duration, never trust extension or client duration. Use bounded memory and safe media probe; no remote URLs. Reject empty, multiple files or unexpected fields. No processing if auth, session, consent or quota fails. Use same clientTurnId for network retry of same payload; reject reused ID with changed content (store SHA-256 input hash in Turn; not a privacy-safe substitute for deleting transcript). Terminal failures cached as safe error, retry as new user turn only. 409 on duplicate in-flight, no second inference.

```json
{"data":{"turnId":"server-uuid","clientTurnId":"client-uuid","transcription":"Is 5 pm free?","reply":"Yes, 5 pm is available.","offer":null,"metrics":{"sttMs":300,"llmMs":500,"toolMs":30,"backendMs":910},"sessionStatus":"ACTIVE"}}
```
Offer DTO `{id,startsAt,endsAt,customerName,expiresAt,sandbox:boolean}`. Canonical UI confirmation displays exact details independent of model text. Confirmation returns `{appointmentId,startsAt,endsAt,customerName,status:"CONFIRMED",sandbox:boolean}`; same offer repeated returns same receipt. For private mode use a simulated receipt, no production appointment row. Decline idempotent if already declined, conflict if confirmed.

## Analytics
`{sessionCount,successfulTurns,failedTurns,confirmedBookings,errorRate:number|null,backendLatencyP50Ms:number|null,backendLatencyP95Ms:number|null}` with range UTC inclusive start/exclusive end, count public sessions separately from private, exclude mock/sandbox receipts from confirmed bookings; nullable stats for empty datasets. SQL percentile_cont or equivalent. Never present example values as measurements.

## Operational endpoints
`GET /healthz` liveness, `GET /readyz` readiness (DB connection and validated required config, no paid provider ping). Generic output `{status:"ok"}` or 503. Nginx can restrict readiness to operator/local network. OpenAPI document generated or maintained against Zod schemas in code; contract tests verify examples and error shapes.
