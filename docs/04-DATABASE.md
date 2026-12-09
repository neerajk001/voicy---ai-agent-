# 04 — Database design

## Conventions
PostgreSQL; UUID primary keys generated in app or DB consistently; snake_case database mapping optional, camelCase DTOs. All timestamps `timestamptz(3)` UTC, serialized ISO 8601. Timezone stored as IANA name for display. Prisma migrations committed; constraints not expressible in Prisma added via SQL migration. All owner queries scope by owner ID through agent relation. No raw audio persisted. Do not use production data in tests.

## Entity definitions (normative logical schema)
| Entity | Fields (required unless `?`) | Constraints/indexes |
|---|---|---|
| User | id UUID, clerkId text, createdAt, updatedAt | unique clerkId |
| Agent | id, ownerId FK User, name varchar(80), draftConfig JSONB, publicSlug? varchar(64), publishedConfig? JSONB, publishedRevision int default 0, publishedAt?, archivedAt?, createdAt, updatedAt | unique slug; index ownerId, archivedAt; active limit transactional |
| Session | id, agentId FK Agent, mode enum PRIVATE/PUBLIC, configSnapshot JSONB, configRevision int, status enum ACTIVE/ENDED/EXPIRED/REVOKED, tokenHash? text, consentAt, noticeVersion text, expiresAt, endedAt?, createdAt | index agentId+createdAt; token hash unique nullable; public requires token hash; private no token |
| Turn | id UUID (server), sessionId FK, clientTurnId UUID, inputHash text, inputKind AUDIO/TEXT, inputText? text, replyText? text, status PROCESSING/SUCCEEDED/FAILED, errorCode?, startedAt, finishedAt?, leaseUntil, sttMs?, llmMs?, toolMs?, backendMs?, inputTokens?, outputTokens?, estimatedCostMicros? bigint | unique(sessionId,clientTurnId); partial unique index sessionId where PROCESSING; index sessionId+startedAt |
| ToolExecution | id, turnId FK Turn, providerCallId text, toolName text, safeArguments JSONB, safeResult JSONB?, status SUCCEEDED/FAILED, durationMs, createdAt | unique(turnId,providerCallId); index turnId |
| Slot | id, agentId FK, startsAt, endsAt, createdAt | unique(agentId,startsAt); CHECK end>start and 30-min duration; enforce nonoverlap via exclusion or fixed UTC grid |
| AvailabilityException | id, agentId FK, localDate, closed, open?, close?, reason?, createdAt, updatedAt | unique(agentId,localDate); local-date rules are interpreted in the agent IANA timezone and bounded to the planning horizon |
| BookingOffer | id, sessionId FK, turnId FK Turn, slotId FK, customerName varchar(80), sandboxReceiptId? UUID, status PENDING/CONFIRMED/EXPIRED/DECLINED, expiresAt, createdAt | index sessionId+status; one pending offer per session via partial unique index |
| Appointment | id, agentId FK, slotId FK, offerId? unique FK, customerName varchar(80), customerEmail? varchar(254), customerPhone? varchar(32), customerTimeZone? varchar(64), status CONFIRMED/CANCELLED, createdAt, cancelledAt | customer contact/timezone are captured only at explicit confirmation; public cancellation uses an HMAC token, not a stored raw bearer token |
| AppointmentEvent | id, appointmentId FK, type CONFIRMED/CANCELLED/RESCHEDULED, fromStatus?, toStatus, slotId?, createdAt | append-only lifecycle history; cascades with the appointment and is written in the same transaction as the mutation |
| UsageBucket | id, scopeKey text, windowStart timestamptz, windowKind text, turns int, reservedMicros bigint, actualMicros bigint, createdAt | unique(scopeKey,windowKind,windowStart); counters >=0; expire short windows |
| AppointmentNotification | id, appointmentId FK, slotId?, dedupeKey, type, status, scheduledAt, attempts, lastError?, sentAt?, createdAt, updatedAt | unique dedupeKey; indexed due work; transactional booking outbox with bounded retries |

Use `Turn` as canonical transcript: each succeeded turn has inputText and replyText. Failed turns may store inputText (if transcribed) and a safe error code. No separate Message entity needed in V1; API derives ordered messages. Do not expose provider raw payloads or reasoning. Confirmation is a separate persisted event represented by Appointment/BookingOffer; appointment lifecycle changes also append AppointmentEvent rows. Session transcript displays a canonical booking event alongside turns. Owner data views use safe DTOs, not ORM records.

`draftConfig`, `publishedConfig`, `configSnapshot` use versioned Zod schema in contracts: `{schemaVersion:1,businessName,systemPrompt,timezone,language,voicePreference,openingInfo,contactInfo,faqs:[{question,answer}],bookingEnabled}`. Agent `name` is owner-visible label and public display name; snapshot also includes `displayName`. Published content changes only on publish. Config revision is server-managed; PRIVATE uses current draft, revision 0 (or explicit draft revision if later introduced). Slots/bookings are live operational data, not copied into snapshots. Scope slots to agent derived from session.

## ERD
```mermaid
erDiagram
 USER ||--o{ AGENT : owns
 AGENT ||--o{ SESSION : has
 SESSION ||--o{ TURN : contains
 TURN ||--o{ TOOL_EXECUTION : records
 AGENT ||--o{ SLOT : offers
 AGENT ||--o{ AVAILABILITY_EXCEPTION : overrides
 SESSION ||--o{ BOOKING_OFFER : proposes
 TURN ||--o{ BOOKING_OFFER : originates
 SLOT ||--o{ BOOKING_OFFER : references
 AGENT ||--o{ APPOINTMENT : receives
 SLOT ||--o{ APPOINTMENT : historical
 BOOKING_OFFER o|--o| APPOINTMENT : confirms
 APPOINTMENT ||--o{ APPOINTMENT_NOTIFICATION : queues
```

## Critical constraints and concurrency
- Slots are fixed 30-minute UTC grid aligned (`epoch seconds % 1800 = 0`); adjacent permitted, overlaps impossible with unique(agentId,startsAt). Validate timezone conversion. Reject past slots, >90 days ahead, malformed DST offsets. Owner cannot delete a slot referenced by offers or appointments; return 409, allow future slot removal only if never referenced. Alternative archival of referenced slots is deferred.
- Use SQL partial indexes for active appointment per slot, pending offer per session, processing turn per session. Add CHECK constraints for valid durations/counters and public token requirement. Prisma cannot represent all these in schema; migration SQL is authoritative, test constraints with actual PostgreSQL.
- Use transactions with row locks or SERIALIZABLE retry for agent count, session lease, quotas and confirmation. Lock order: agent → session → turn/offer → slot → usage rows sorted by key, only acquire relevant rows. Never hold transaction across network/LLM requests. Retry serialization conflicts only for DB-only operations.
- Turn lease: in short transaction lock agent/session, mark expired processing turns FAILED, verify no active turn, insert reservation + PROCESSING turn; if duplicate return cached terminal state or 409 TURN_IN_PROGRESS. Store leaseUntil 45s, hard execution deadline <=35s. Finalization is conditional on status PROCESSING and lease still valid; stale workers cannot overwrite terminal state. Reservation remains conservative on ambiguous provider failure; no double spend refund.
- Booking confirmation: lock relevant session/offer/slot, verify offer belongs to session, live availability, expiry, permission and revocation; insert appointment and mark offer confirmed in same transaction. Unique index is last defense. Repeated confirmation of same offer returns same appointment; different offer for same slot returns 409 SLOT_UNAVAILABLE. Never retry a committed mutation blindly.
- Archive agent, do not hard-delete operational bookings by cascade. Session deletion cascades Turn/ToolExecution/BookingOffer; set Appointment.offerId null on offer deletion, keep bookings separately. Booking retention configurable; owner cancel and delete cancelled booking separately. Expire/revoke sessions before purge; block access during deletion. Self-service owner export/deletion is implemented and must remain tenant-scoped; never delete another tenant.

## Migrations
M01 User/Agent/Session; M02 Turn/ToolExecution/UsageBucket with indexes; M03 Slot/BookingOffer/Appointment + constraints. Can combine if fresh repo, but do not rewrite applied migrations. Dev `prisma migrate dev`; prod `prisma migrate deploy`; never `db push` in production. Generate Prisma client using installed compatible version and lockfile. Seed fake business, FAQ and relative future slots for test only; never seed real contact details. Use isolated test DB and explicit reset guard.
