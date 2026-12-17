# Privacy and identity release review

Status: local safeguards implemented; owner identity, policy choices, provider terms, backup state,
and incident assignments are not approved. This checklist is a release gate, not a claim of legal
compliance.

## Data handling confirmed from the repository

- Owner sign-in uses Clerk. `user.deleted` is accepted only after signature verification with the
  raw request body; it removes the matching local `User` row and its cascaded workspace data. The
  endpoint is idempotent for repeated deliveries. Production startup requires
  `CLERK_WEBHOOK_SIGNING_SECRET`.
- Owner Settings can export JSON/CSV or delete application workspace data. Deleting the application
  row does not delete the external Clerk identity. Visitors can request deletion through the
  configured privacy contact; there is no visitor self-service deletion route.
- Workspace deletion removes the owner's private/public quota and spend scopes and its per-agent
  counters, while retaining platform-wide aggregate spend totals that contain no owner key.
- Public consent stores its notice version and timestamp. Notice version 2 describes current
  providers and environment-configured operator/contact/retention values.
- The app does not retain raw audio. Live audio is sent to Groq for transcription. Text/context is
  sent to OpenAI to generate replies. Clerk handles owner sign-in; configured SMTP handles booking
  email. Browser/device speech synthesis may involve browser or device services.
- Session/transcript retention defaults to 30 days; confirmed bookings default to 90 days. The
  scheduled cleanup runs periodically, so deletion may happen after the age threshold. Operators
  can configure the periods.
- Application logs contain request metadata and sanitized error categories. The repository does
  not configure a log retention destination or deployed backup system. Backups may retain deleted
  records until the actual backup rotation expires them.
- Account merges in Clerk are not supported by the deletion webhook. Keep merge operations disabled
  until a merge-aware migration covers agent ownership, transcripts, bookings, and spend counters.

## Owner decisions required before a public release

- [ ] Set `NEXT_PUBLIC_SERVICE_OPERATOR` to the actual public business/legal name.
- [ ] Set `NEXT_PUBLIC_PRIVACY_CONTACT` to a monitored email or HTTPS privacy request page.
- [ ] Review the provider list, provider terms, provider retention, email vendor and browser speech
  behavior against the exact production settings.
- [ ] Approve transcript, booking, log, and backup retention periods; configure the backup system,
  encryption/access policy, off-host storage, rotation, and an observed restore test.
- [ ] Configure Clerk's `/api/webhooks/clerk` endpoint for `user.deleted`, store its signing secret,
  verify delivery/replay in staging, and keep user merging disabled until supported.
- [ ] Decide whether deleting an application workspace should also delete the Clerk identity, and
  provide a clear owner-facing identity deletion path if required.
- [ ] Name a primary and backup incident owner; record the monitored contact channel, escalation
  path, access to provider/Clerk/deployment logs, and incident record location.
- [ ] Have the service operator and qualified privacy/legal reviewer approve the final notice and
  customer request/incident process for the regions where the service will operate.

## Incident response record

- Primary owner: **not assigned**
- Backup owner: **not assigned**
- Monitored incident channel: **not configured**
- Log destination/retention: **not configured in this repository**
- Backup destination/rotation: **not configured in this repository**
- Provider and Clerk incident contacts: **owner to record after vendor/account selection**

On a suspected incident, the operator needs to be able to disable public access, disable live
provider calls, restrict or rotate credentials, preserve relevant redacted logs, assess affected
records, and follow notification decisions approved for the applicable region. No legal reporting
deadline or compliance status is asserted here.
