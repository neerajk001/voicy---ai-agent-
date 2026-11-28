# 08 — UX and frontend implementation

## Information architecture
| Route | Purpose |
|---|---|
| / | Minimal landing page explaining create/test/share; sign in CTA |
| /sign-in, /sign-up | Clerk Google sign-in (configure supported redirect URLs) |
| /dashboard | Summary, recent sessions and create CTA |
| /agents | Agent list, draft/published, empty/loading/error |
| /agents/new | Receptionist template form |
| /agents/[id] | Configure draft, FAQ, timezone, voice, publish/unpublish |
| /agents/[id]/playground | Private push-to-talk/text, transcript, test booking |
| /agents/[id]/slots | Add/remove fixed future slots, display timezone |
| /agents/[id]/appointments | Bookings list, cancel, filter |
| /agents/[id]/sessions | Session history, transcript, delete |
| /agents/[id]/analytics | Aggregate metrics and date filter |
| /talk/[slug] | Public minimal voice experience, consent, end session |

Use dashboard layout with sidebar, header, responsive navigation. Use reusable `AgentCard`, `AgentForm`, `VoicePlayground`, `MicButton`, `VoiceStatus`, `Transcript`, `BookingOfferCard`, `SessionTable`, `MetricCard`, `EmptyState`. Design restrained neutral palette, one accent, clear typography, no fabricated metrics, no excessive motion. Form validation inline; label draft vs published revision and warn unsaved/unpublished changes. Destructive actions require clear confirmation. Copy link button actually copies; disabled if unpublished. Public URL no sign-in required; show AI disclosure prominently. Use text fallback and transcript alongside audio.

## UI interaction contracts
- Server state via TanStack Query; typed client calls same-origin `/api/v1`, attach Clerk Bearer on owner endpoints. Public session token kept in hook state, never in query key/log/localStorage. Clear query cache on logout. No token leakage to third-party analytics.
- Form schema shared; server remains authoritative. Optimistic UI only for reversible operations, not publishing, booking or deletion. Show loading/disabled states for in-flight submit. Toast success only after response.
- Start voice session only after explicit consent; microphone permission after user gesture. Show recording timer and Stop button; stop automatically at limit. Play only after receiving final reply. Pause/cancel playback when end clicked. No simultaneous recording/playback. Text fallback accessible during idle/error. Retry with same ID for ambiguous transport failure; new turn only after terminal failure or explicit user action. End session on explicit action; best-effort cleanup on navigation; server expiry authoritative.
- Offer card must show local date, timezone, start/end, customer name and expiry. Confirm/Decline buttons call server; show loading, expired, conflict, success receipt, sandbox label. Never update status based solely on assistant text. On session end disable offers. Do not present real booking in playground.
- Analytics definitions follow API. Date range defaults last 7 days; nullable metrics displayed as '—'. Do not use made-up graph data outside clearly labeled design mocks.

## Accessibility and device support
Keyboard operable controls, focus visible, ARIA live polite for status (avoid duplicate reading of spoken reply), text alternatives, contrast, reduced-motion respect. Prefer Chromium initially, test Firefox/Safari where possible, use feature detection not browser sniffing. No mic requires HTTPS/localhost; permission denied and unsupported MediaRecorder/SpeechSynthesis must still allow text. Mobile layout single column, no horizontal overflow. Time formatting via Intl.DateTimeFormat with agent timezone; date input conversion using well-tested IANA timezone library or Temporal polyfill; never append Z to local wall time.

## Acceptance
Owner can create/configure/test without manual DB edits; public can consent and converse; correct agent/tenant in all requests; screen clearly distinguishes test vs real booking, errors and expired state; all pages have loading/error/empty states. E2E runs deterministic mocks with fake mic or text fallback. Real device mic/TTS checked manually after approval.
