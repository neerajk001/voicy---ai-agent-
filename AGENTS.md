# AGENTS.md — Autonomous implementation contract

Project codename: Voice Studio. Specification revision 1.0, 2026-11-24.

## Mission
Build a small multi-tenant browser voice-agent SaaS. Users sign in, configure a receptionist agent, test it, publish a shareable link, and review conversations and appointment bookings. Start with a cascaded push-to-talk engine; do not implement future versions prematurely.

## Read order (before changing code)
1. README.md and docs/01-PRD.md (scope and acceptance).
2. docs/02-ROADMAP.md and docs/03-STACK-ARCHITECTURE.md (boundaries).
3. docs/04-DATABASE.md, docs/05-API.md, docs/06-VOICE-ENGINE.md, docs/07-TOOLS-BOOKING.md.
4. docs/08-FRONTEND.md, docs/09-SECURITY-COST.md, docs/10-TESTS-EVALS.md.
5. docs/11-DEPLOYMENT.md, docs/12-ENV-CONFIG.md, docs/13-IMPLEMENTATION.md, docs/14-REFERENCES.md.

Normative priority: this file governs agent behavior; PRD governs scope; DB/API/voice/tools docs govern contracts; security doc overrides convenience; implementation doc governs ordering. Report a material conflict rather than silently inventing behavior. Record small implementation decisions in docs/DECISIONS.md; update docs/PROGRESS.md after each milestone. Never modify the specification merely to make a failing test pass.

## Working protocol
- Inspect the repo, git status and existing conventions first. Preserve user changes; never reset, force-push, delete user files, or overwrite an existing project blindly. If empty, scaffold the workspace per architecture doc.
- Select the earliest incomplete milestone whose dependencies pass. Implement one vertical slice at a time. Use narrow changes, strict TypeScript, Zod at boundaries, small pure functions, explicit errors and structured logs. Avoid speculative abstraction.
- Run formatting, lint, type checks, focused tests and build after each slice. Fix failures before moving forward; do not disable tests, auth, types or cost gates to get green checks. Report exact commands and outcomes, including skipped tests and reasons.
- Prefer deterministic mocks for tests and local demos. No real external API calls, paid usage, public exposure, third-party account creation, SSH to VPS, production migration, or push/deploy without explicit user authorization. Never print credentials. No fabricated benchmark or test outcomes.
- Install compatible stable dependencies only; read official SDK docs, pin runtime/package manager and commit the lockfile. Do not automatically upgrade unrelated packages. Model IDs configurable; no deprecated model fallback or guessed SDK methods.
- When credentials, DNS, VPS sizing or a paid smoke test are missing, continue independent local work and document a blocked live integration. Do not build a production auth bypass. Mock auth is test-only and cannot start in production.
- At completion of each milestone: list files changed, acceptance IDs met, tests run, known gaps, and next milestone. If interrupted, resume from PROGRESS.md and verify existing work.

## Scope guardrails
V0.1 = local engine spike. V0.2 = authenticated builder/private playground. V0.3 = booking and evaluations. V1.0 = controlled public beta with quotas and operational readiness. V1.1+ is explicitly deferred. No phone numbers, voice cloning, arbitrary webhooks, arbitrary code/SQL execution, billing, multi-member organizations, RAG or real-time voice in V1.0. Do not install Redis/BullMQ or a GPU stack in the baseline.

## Completion standard
A milestone is done only if its acceptance checks pass in the appropriate environment. V1.0 production release requires all local gates plus owner-approved live provider/auth smoke tests, quota settings, backup restore test, HTTPS, privacy notice and deployment verification. A working local build is not a released SaaS.
