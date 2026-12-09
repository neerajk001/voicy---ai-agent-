# API contract summary (release candidate)

Base path: `/api/v1`. JSON UTF-8. Owner routes require a Clerk Bearer token (or the test-only
`x-test-user-id` header when `AUTH_MODE=test` and `NODE_ENV=test`). Public visitor routes use a
scoped session token; the display and session-start endpoints are unauthenticated but gated by the
global public switch.

Success: `{ "data": ... }`. Lists: `{ "data": [...], "page": { "nextCursor": string | null } }`.
Errors: `{ "error": { "code", "message", "requestId", "retryAfterSeconds?" } }`.

Source of truth for runtime validation is the Zod contracts in `packages/contracts/src/*`; route
handlers validate with those schemas. This document is maintained alongside them. Integration tests
assert the actual envelopes and status codes (see `apps/api/test/integration/*`). No generated
OpenAPI file is produced yet.

## Owner endpoints

| Method | Path | Contract source | Notes |
|---|---|---|---|
| GET | `/me` | literal `{data:{id}}` | resolves/creates User by Clerk id |
| GET | `/me/export` | `ownerExportQuerySchema` | JSON archive by default; `?format=csv` returns transcript/booking CSV; excludes public session token hashes |
| DELETE | `/me` | `{confirm:"DELETE"}` | cascades tenant application data |
| GET | `/me/usage` | `analyticsQuerySchema` → `UsageSummary` | default last 30 days; monetary values are decimal strings |
| GET | `/agents` | `listAgentsQuerySchema` | active only, cursor `(createdAt,id)` |
| POST | `/agents` | `createAgentRequestSchema` | 201; five-active cap |
| GET | `/agents/:agentId` | `uuidSchema` | 404 for foreign/archived |
| PATCH | `/agents/:agentId` | `updateAgentRequestSchema` | full config replacement |
| DELETE | `/agents/:agentId` | `uuidSchema` | archive + revoke public sessions |
| POST | `/agents/:agentId/publish` | `PublishResult` | 403 `PUBLIC_DISABLED` in production mock |
| POST | `/agents/:agentId/unpublish` | 204 | revokes active public sessions |
| GET | `/agents/:agentId/analytics` | `analyticsQuerySchema` → `AnalyticsMetrics` | ≤90 days; includes UTC daily activity points |
| GET | `/agents/:agentId/analytics/export` | `analyticsQuerySchema` → CSV | no-store aggregate and daily analytics export |
| POST | `/agents/:agentId/sessions` | `createPrivateSessionRequestSchema` | private snapshot plus configured `maxTurns` |
| GET | `/agents/:agentId/sessions` | `sessionListQuerySchema` | summaries |
| GET | `/agents/:agentId/slots` | `slotListQuerySchema` → `SlotDto[]` | agent timezone |
| POST | `/agents/:agentId/slots` | `createSlotRequestSchema` | 30-min UTC grid |
| POST | `/agents/:agentId/slots/bulk` | `bulkCreateSlotsRequestSchema` → `BulkSlotResult` | weekly-hours generation, max 1,000 generated slots |
| DELETE | `/agents/:agentId/slots/bulk` | `bulkDeleteSlotsRequestSchema` → `{deleted,skipped}` | bounded future range; booked/referenced slots are preserved |
| DELETE | `/agents/:agentId/slots/:slotId` | — | 409 when referenced |
| GET | `/agents/:agentId/availability-exceptions` | — → `AvailabilityException[]` | future owner-scoped exceptions |
| POST | `/agents/:agentId/availability-exceptions` | `createAvailabilityExceptionRequestSchema` → `AvailabilityException` | bounded local-date exception |
| DELETE | `/agents/:agentId/availability-exceptions/:exceptionId` | UUID params | owner-scoped removal |
| GET | `/agents/:agentId/appointments` | `appointmentListQuerySchema` | confirmed/cancelled with lifecycle `history[]` |
| POST | `/agents/:agentId/appointments/:id/cancel` | — | idempotent |
| DELETE | `/agents/:agentId/appointments/:id` | — | cancelled only |
| POST | `/sessions/:sessionId/turns` | `submitTextTurnRequestSchema` or multipart `audio` + `clientTurnId` | private owner only; 200 `TurnSubmissionResult` |
| GET | `/sessions/:sessionId` | — | `SessionDetail` |
| DELETE | `/sessions/:sessionId` | 204 | cascades turns |
| POST | `/sessions/:sessionId/end` | 204 | idempotent |
| POST | `/sessions/:sessionId/offers/:offerId/confirm` | `confirmOfferRequestSchema` | private sandbox receipt; optional validated customer timezone |
| POST | `/sessions/:sessionId/offers/:offerId/decline` | `declineOfferRequestSchema` | 204 |
| POST | `/public/appointments/:appointmentId/cancel` | `{token}` | signed expiring token; idempotent |
| POST | `/public/appointments/:appointmentId/slots` | `publicAppointmentSlotsRequestSchema` | signed token; bounded date range; future slots only |
| POST | `/public/appointments/:appointmentId/reschedule` | `publicAppointmentRescheduleRequestSchema` | signed token; atomic move to an unbooked slot |

## Public endpoints

| Method | Path | Contract source | Notes |
|---|---|---|---|
| GET | `/public/agents/:slug` | `publicSlugParamsSchema` → `PublicAgentDisplay` | display-only payload |
| POST | `/public/agents/:slug/sessions` | `publicSessionStartSchema` → `PublicSessionCreated` | consent + notice version "1" |
| POST | `/sessions/:sessionId/turns` | scoped Bearer token + text/audio schema | same path as owner, resolved by token |
| POST | `/sessions/:sessionId/offers/:offerId/confirm` | scoped token + confirm schema | real booking |
| POST | `/public/appointments/:appointmentId/cancel` | `{token}` | cancels the referenced public appointment |
| POST | `/public/appointments/:appointmentId/slots` | `{token,from?,to?}` | lists up to 8 available slots for the appointment's agent |
| POST | `/public/appointments/:appointmentId/reschedule` | `{token,slotId}` | moves the confirmed appointment atomically |
| POST | `/sessions/:sessionId/offers/:offerId/decline` | scoped token | 204 |
| POST | `/sessions/:sessionId/end` | scoped token | 204 |

## Error codes used

`INVALID_INPUT`, `UNAUTHENTICATED`, `PUBLIC_DISABLED`, `CONSENT_REQUIRED`, `NOT_FOUND`,
`CONFLICT`, `TURN_IN_PROGRESS`, `SLOT_UNAVAILABLE`, `OFFER_EXPIRED`, `SESSION_EXPIRED`,
`AUDIO_TOO_LARGE`, `UNSUPPORTED_AUDIO`, `NO_SPEECH`, `RATE_LIMIT`, `QUOTA_EXCEEDED`,
`PROVIDER_ERROR`, `SERVICE_UNAVAILABLE`, `TURN_TIMEOUT`, `INTERNAL_ERROR`.

Mapping lives in `apps/api/src/http-errors.ts`; unexpected errors never return provider text or
stack traces. Request IDs are echoed in `x-request-id`.

## Automated verification

- `packages/contracts/test/*` covers schema bounds (config, timezones/FAQ limits, tool arguments,
  error/health envelopes).
- `apps/api/test/integration/*` asserts success envelopes, status codes, tenant isolation, token
  scoping, offer/receipt shapes, quota and race behavior.
- `pnpm eval` maps all 30 acceptance scenarios to those deterministic tests.
