# Release-candidate test report (M06)

Date: 2026-11-26. Environment: Windows 11, Node v22.23.2, pnpm 10.32.1, PostgreSQL 17 (Docker,
127.0.0.1:5435), Docker 29.3.1. No live Clerk/OpenAI/Groq calls, no paid usage, no deployment.

## Gates actually run

| Gate | Command | Result |
|---|---|---|
| Frozen install | `pnpm install --frozen-lockfile` | pass |
| Format | `pnpm format:check` | pass |
| Lint | `pnpm lint` | pass |
| Types | `pnpm typecheck` | pass (5/5) |
| Unit | `pnpm test` | 70 pass (contracts 20, engine 21, api 22, web 7) |
| Integration | `pnpm test:integration` | 50 pass (agent 9, session 14, booking 16, public 11) |
| Evaluations | `pnpm eval` | 30/30 cases pass, 120 tests observed; reports in `tests/evals/` |
| Build | `pnpm build` | pass (5/5); routes include `/talk/[slug]`, analytics, privacy |
| E2E | `pnpm test:e2e` | 8 pass: typed public turn, fake-microphone turn, unknown slug, axe on `/`, `/privacy` and `/talk`, keyboard focus, mobile overflow |
| Docker API | `docker build -f infra/docker/api.Dockerfile` | image built |
| Docker web | `docker build -f infra/docker/web.Dockerfile` | image built |
| Compose | `docker compose -f compose.yml config` | valid, including read-only hardening |
| Nginx | `nginx -t` with temporary self-signed certs | syntax OK |
| Retention | `pnpm --filter @voice/api retention -- --dry-run` | counts only, exit 0 |
| Backup/restore | pg_dump test DB, restore into new DB | identical counts: agents 1, sessions 1, turns 5, appointments 0 |
| Container smoke | API + web on a user-defined Docker network | `/healthz` ok; web root 200; `/talk/<slug>` 200; web proxy returns display JSON |
| Hardened containers | read-only root, tmpfs `/tmp`, `cap-drop ALL`, `no-new-privileges` | ready; proxy/talk smoke passed |
| Contract artifact | `docs/API-CONTRACT.md` | maintained against Zod schemas and integration assertions |

## Evaluations (deterministic mock only)

30 cases E01–E30 map to deterministic tests in `tests/evals/cases.json`. The runner builds workspace
packages, migrates `TEST_DATABASE_URL`, runs all unit/integration tests with JSON reporters and
writes `tests/evals/report.json`/`report.md`. All 30 cases were covered by passing tests in this
run. This is **not** a live-model accuracy or speech-recognition (WER) measurement.

## Acceptance areas

- P01–P03: auth fail-closed/test adapter, tenant isolation, agent CRUD/cap/snapshots.
- P04–P06: private text/audio playground, persisted transcripts, history/deletion.
- P07–P08: slot lifecycle, tool-mediated offers, explicit confirmation, atomic public booking and
  private sandbox receipts.
- P09–P14: publish/revoke, scoped tokens, consent/notice, quotas/rate limits, analytics, no raw audio
  retention, retention command (scheduling/spend ceilings still operator/live tasks).
- P15–P16: text fallback, ARIA status, keyboard-operable controls, axe checks, mobile overflow
  checks. Audible TTS output was not asserted in headless Chromium.
- P17: mock default, public disabled by default, production mock publish rejected, live public
  requires non-zero budgets. Per-turn cost reservation remains a live-mode task.
- P18: Dockerfiles, compose, Nginx config, health/readiness, backup/restore drill, runbook.
  HTTPS/public launch/VPS sizing remain owner/deployment tasks.

## Known gaps / not verified

- Live Clerk sign-in, live STT/LLM, model/pricing selection, real evaluation smoke and public launch
  are blocked pending owner credentials/approval (M07).
- Public per-turn cost ceilings, process-level `MAX_CONCURRENT_TURNS`, trusted-proxy IP handling and
  scheduled retention remain open; the runbook lists them as launch blockers.
- Headless E2E exercises fake microphone capture and mock transcription but not audible playback;
  perform a manual Chromium listen check before beta.
- Privacy notice contact is a placeholder and is marked a launch blocker.
- No load/soak test, uptime monitoring or production backup rotation was performed.
- CI workflow includes migrations, unit/integration, eval, build and Playwright E2E but has not been
  executed on GitHub from this environment; CI remains unverified.

## Accessibility/responsive checks performed

| Check | Result |
|---|---|
| axe serious/critical violations on `/`, `/privacy`, `/talk` consent | none in the tested states |
| Keyboard focus/consent operable | pass (E2E) |
| Mobile 390x844 horizontal overflow on `/`, `/privacy` | none |
| Reduced motion / decorative animation | no decorative animations used |
| Screen-reader full walkthrough | not performed; ARIA live status and text fallback implemented |

No metrics or screenshots in this report are fabricated; only the commands/results above were run.
