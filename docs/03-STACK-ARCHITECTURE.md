# 03 — Technology stack and system architecture

## Stack (baseline)
| Concern | Choice |
|---|---|
| Language/runtime | TypeScript strict; Node.js active LTS compatible with selected dependencies (record exact version in .nvmrc and engines) |
| Workspace | pnpm + Turborepo; lockfile committed |
| Frontend | Next.js App Router, React, Tailwind, shadcn/ui, Lucide, TanStack Query for server state |
| API | Express, Zod, structured Pino logs, bounded multipart uploads, Node SDKs |
| Identity | Clerk Google OAuth, @clerk/nextjs + @clerk/express |
| Storage | PostgreSQL with Prisma; Neon recommended initially, local Docker PG for dev or VPS PG after capacity check |
| AI | Groq Whisper STT optional free tier, OpenAI Responses API tool-capable cost-efficient model; mock adapters by default |
| Speech playback | Browser SpeechSynthesis; device-specific voices, text fallback |
| Testing | Vitest, Supertest, Playwright, real local PostgreSQL for integration |
| Infrastructure | Existing VPS, Docker Compose, Nginx TLS, GitHub Actions CI |

Resolve stable versions once, record package manager version in root `package.json`, pin Docker base image major/patch or digest, check official docs for Prisma generator/adapter configuration and Next standalone output. No external vector store, Redis, queue, GPU, file storage or separate speech server in baseline.

## HLD
```mermaid
flowchart TD
  Owner[Owner dashboard] --> Proxy[Nginx HTTPS]
  Visitor[Public browser voice UI] --> Proxy
  Proxy --> Web[Next.js web app]
  Proxy --> API[Express API /api/v1]
  Owner -. Clerk sign-in .-> Clerk[Clerk]
  API -. Verify Clerk credentials .-> Clerk
  API --> Services[Agents / sessions / appointments / analytics]
  Services --> Engine[Voice engine package]
  Services --> DB[(PostgreSQL)]
  Engine --> STT[STT adapter]
  Engine --> LLM[LLM adapter]
  Engine --> Tools[Allowlisted tool executor]
  Tools --> Services
  STT --> Groq[Groq or mock]
  LLM --> OpenAI[OpenAI or mock]
  API -->|Text reply| Visitor
  Visitor --> TTS[Browser speech synthesis]
```

One web container, one API container; optional local database container. Web and API share a public origin through reverse proxy. API and DB are not publicly bound. Data plane: one turn HTTP request. Control plane: owner CRUD and publish. All permissions and mutations live in API. Browser TTS is not a server dependency. Engine package has no Express/Next/Prisma imports: inject repository/tool interfaces. API composition root wires concrete providers and DB. API and web share schemas/types; no web import of secrets/DB/provider packages.

## Key components
- Owner API: resolve Clerk user ID, scope database reads/writes, validate drafts and publish snapshot.
- Session service: create scoped access, reserve quota, acquire turn lease, load immutable snapshot, persist lifecycle.
- Voice engine: transcribe, build bounded context, call model, loop over allowed tools, return typed result.
- Booking service: canonical availability and confirmation state, transaction/unique constraints, audit.
- Analytics: SQL aggregates over turns/sessions/bookings; no raw prompts in logs.

## Monorepo layout
```text
voice-studio/
  AGENTS.md
  README.md
  apps/
    web/src/app/{(auth),(dashboard),talk/[slug]}/
    web/src/components/{ui,agents,voice}/
    web/src/hooks/{use-recorder,use-voice-session,use-speech}.ts
    web/src/lib/api.ts
    api/src/{server.ts,app.ts,config.ts}
    api/src/middleware/{auth,session-auth,errors,limits,request-id}.ts
    api/src/modules/{agents,sessions,appointments,analytics}/
    api/src/adapters/{repositories,providers}/
  packages/
    contracts/src/{agent,session,tool,booking,error}.ts
    voice-engine/src/{orchestrator,context,types,errors}.ts
    voice-engine/src/providers/{mock,groq-stt,openai-llm}.ts
    voice-engine/src/tools/{registry,executor}.ts
    database/prisma/{schema.prisma,migrations}/
    database/src/index.ts
  tests/{e2e,evals}/
  infra/{nginx,docker,scripts}/
  docs/
  compose.dev.yml
  compose.yml
  turbo.json
  pnpm-workspace.yaml
  package.json
  .env.example
  .github/workflows/ci.yml
```

Dependency direction: `web → contracts`; `api → contracts, database, voice-engine`; `voice-engine → contracts` (SDKs behind providers); `database → Prisma`. No circular dependencies. Package names `@voice/contracts`, `@voice/engine`, `@voice/db`. Export types through explicit package exports. Single source Zod schemas; avoid hand-maintained duplicated DTOs. API version `/api/v1`; breaking changes use version bump. Root scripts dev/build/lint/typecheck/test/test:integration/test:e2e/eval/db:generate/db:migrate:dev/db:migrate:deploy/format:check. Root dev uses web port 3000, API 4000, dev proxy `/api/v1` to API; integration tests use isolated test DB. Production Nginx routes API directly, no double prefix stripping.

## Runtime sequence
```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as PostgreSQL
  participant S as STT
  participant L as LLM
  B->>A: Start session + consent
  A->>D: snapshot + session token hash
  A-->>B: session ID + scoped token (public)
  B->>A: turn ID + audio or text
  A->>D: Atomic quota reservation and turn lease
  opt audio turn
    A->>S: Transcribe bounded audio
    S-->>A: Text
  end
  A->>D: Load recent history and snapshot
  A->>L: Instructions + context + allowed tools
  loop at most 3 tool calls total
    L-->>A: Tool request
    A->>D: Validate and execute read/offer tool
    A->>L: Tool output
  end
  L-->>A: Final response
  A->>D: Persist final turn and release lease
  A-->>B: Transcript + reply + metrics + optional offer
  B->>B: SpeechSynthesis playback
  opt explicit confirmation
    B->>A: Confirm offer with idempotency key
    A->>D: Atomic booking and audit
    A-->>B: Canonical booking result
  end
```

The LLM cannot directly commit bookings. Confirmation endpoint is a deliberately stronger design than relying on an LLM interpretation of a spoken yes. V1 voice conversation proposes the booking; actual commit requires a visible confirmation action. Spoken-only confirmation is deferred.
