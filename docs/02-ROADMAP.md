# 02 — Version roadmap

Versions are gated by acceptance, not dates. Rough solo development estimates are optional and deliberately not a promise. Implement the current version only.

| Version | Scope | Exit gate |
|---|---|---|
| V0.1 | Local push-to-talk spike, mock then optional live STT/LLM, browser TTS, typed pipeline | One spoken/text turn works, microphone cleanup and error tests; paid smoke optional/approved |
| V0.2 | Monorepo, PostgreSQL, Clerk, draft agent CRUD, private sessions, transcripts and history | P01–P06, P15–P16 private checks pass |
| V0.3 | Owner slot management, typed tools, explicit confirmation, atomic booking, metrics, evals | P07–P08, P11–P13 local gates pass |
| V1.0 | Publish/revoke, public sessions, abuse/spend controls, retention, operations, deploy-ready beta | All MUST requirements, owner-approved live tests and launch checklist |
| V1.1 | Continuous half-duplex browser turns using VAD, improved TTS, performance tuning | Measure latency and silence/interrupt behavior, retain push-to-talk fallback |
| V1.2 | Optional OpenAI Realtime or GPT-Live WebRTC mode, server-controlled tools | Verified model support/cost, backend authoritative actions, cancellation and hard session limits |
| V1.3 | Knowledge base and retrieval, embeddable widget, more safe templates | Retrieval evals, content isolation, embed security |
| V2.0 | Workspaces/roles, metered billing, integrations and telephony if validated | Tenant authorization redesign, compliance review, unit economics and provider spend caps |

## Upgrade decisions
V1.1: test VAD on real background noise; never listen during browser playback unless echo cancellation/barge-in is intentionally implemented. Add local Kokoro or neural TTS only after checking CPU/browser support, licensing and actual performance. V1.2: prefer direct WebRTC for audio; standard API keys never reach browser; ephemeral credentials minted on server after quota check, trusted sideband tool control; evaluate current Live/Realtime model catalog and enforce session policy server-side. V1.3: ingest only permitted docs, isolate retrieval by tenant, treat retrieved text as untrusted, record citations, evaluate hallucinations. V2: use Redis only when multiple instances or throughput require it; BullMQ for noninteractive work such as post-session analysis, never in synchronous audio turn path. Add paid services only on approval.

## Explicitly frozen scope
Do not scaffold a fake implementation of future features. Provider interfaces and versioned API contracts are sufficient extension points. Do not add billing, teams, RAG, websocket server, external calendar, Twilio, or GPU hosting to V1.0 just because they appear on this roadmap.
