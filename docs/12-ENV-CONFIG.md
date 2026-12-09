# 12 — Environment variables and configuration

Implement Zod environment validation, safe startup failure, typed config. Commit `.env.example` placeholders only. Separate `apps/web/.env.local` and API runtime env or documented root loading. No actual secret in repository, Docker layers or logs. Test env separate, no implicit use of production credentials.

## Web
| Variable | Default/example | Notes |
|---|---|---|
| NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY | empty | Public key; required for real auth |
| CLERK_SECRET_KEY | empty | Next server only if Clerk setup requires; never NEXT_PUBLIC |
| NEXT_PUBLIC_APP_URL | http://localhost:3000 | Public origin; HTTPS prod |
| NEXT_PUBLIC_PRIVACY_CONTACT | the Voicy operator | Public deletion/privacy contact; set the same value in the API environment. Public production requires a valid email address or HTTPS contact URL |
| API_INTERNAL_URL | http://localhost:4000 | Server/dev proxy only; prod internal API service |

## API
| Variable | Default | Notes |
|---|---|---|
| NODE_ENV | development | production rejects mocks/test auth for public |
| PORT | 4000 | Internal only |
| APP_ORIGIN | http://localhost:3000 | exact origin |
| DATABASE_URL | placeholder | PostgreSQL runtime URL, SSL hosted |
| DIRECT_DATABASE_URL | optional | Migration connection if DB provider needs direct URL; use installed Prisma supported config |
| CLERK_SECRET_KEY | empty | required for real owner auth |
| CLERK_PUBLISHABLE_KEY | empty | if SDK requires |
| AUTH_MODE | clerk | `test` only NODE_ENV=test; separate test server |
| AI_MODE | mock | `live` only with allow flag and config |
| ALLOW_LIVE_AI | false | explicit opt-in |
| PUBLIC_ENABLED | false | global kill switch; prod true requires live mode and launch checklist |
| NEXT_PUBLIC_PRIVACY_CONTACT | same as Web | Required as a valid email address or HTTPS URL when public production is enabled |
| OPENAI_API_KEY | empty | live LLM only |
| OPENAI_MODEL | empty | verified cost-efficient Responses function-capable model |
| GROQ_API_KEY | empty | required when live STT=groq |
| STT_PROVIDER | groq | ignored in mock; optional openai adapter later |
| GROQ_STT_MODEL | whisper-large-v3-turbo | verify catalog |
| RATE_LIMIT_HMAC_SECRET | empty | >=32 random bytes, required in prod; test fixed fixture |
| TRUST_PROXY | empty | Reverse-proxy hops (e.g. `1` behind Nginx) or CIDR list; `true` is rejected because it makes `X-Forwarded-For` spoofable |
| RETENTION_SCHEDULER_ENABLED | true in production | In-process periodic retention runs; operator `pnpm retention` remains available. Production startup rejects this setting when disabled. |
| RETENTION_INTERVAL_MINUTES | 1440 | Interval for the scheduler when enabled |
| EMAIL_DELIVERY_MODE | disabled | `disabled` or `mock` for local work; production public access requires the owner-approved live SMTP integration, which is intentionally not enabled in this repository-only remediation pass |
| NOTIFICATION_INTERVAL_SECONDS | 30 | Poll interval for the database-backed appointment notification outbox |
| LOG_LEVEL | info | safe log metadata only |

## Limits (initial defaults)
| Variable | Default |
|---|---:|
| MAX_AGENTS_PER_OWNER | 5 |
| SESSION_TTL_SECONDS | 300 |
| MAX_TURNS_PER_SESSION | 20 |
| MAX_AUDIO_SECONDS | 30 |
| MAX_AUDIO_BYTES | 5242880 |
| MAX_CONTEXT_TOKENS | 6000 |
| MAX_MODEL_INPUT_TOKENS | 8000 |
| MAX_MODEL_OUTPUT_TOKENS | 256 |
| MAX_HISTORY_TURNS | 8 |
| MAX_TOOL_CALLS | 3 |
| MAX_LLM_CALLS | 4 |
| TURN_DEADLINE_MS | 35000 |
| TURN_LEASE_MS | 45000 |
| OFFER_TTL_SECONDS | 120 |
| MAX_CONCURRENT_TURNS | 4 |
| PUBLIC_OWNER_TURNS_PER_DAY | 500 | Per-owner public turn limit across all published agents |
| PUBLIC_BOOKING_CONFIRMS_PER_DAY | 20 | Per-public-session daily cap for booking confirmation attempts |
| PUBLIC_APPOINTMENT_ACTIONS_PER_10MIN | 20 | Per-IP cap for public cancellation, slot lookup and rescheduling requests |
| PUBLIC_IP_STARTS_PER_10MIN | 5 |
| PUBLIC_IP_TURNS_PER_DAY | 20 |
| PUBLIC_AGENT_TURNS_PER_DAY | 100 |
| PRIVATE_OWNER_TURNS_PER_DAY | 100 |
| GLOBAL_TURNS_PER_DAY | 300 |
| TRANSCRIPT_RETENTION_DAYS | 30 |
| BOOKING_RETENTION_DAYS | 90 |
| DAILY_BUDGET_USD_MICROS | 0 |
| MONTHLY_BUDGET_USD_MICROS | 0 |
| LLM_INPUT_USD_MICROS_PER_MILLION | unset |
| LLM_OUTPUT_USD_MICROS_PER_MILLION | unset |
| STT_USD_MICROS_PER_MINUTE | unset |
| STT_MIN_BILLABLE_SECONDS | unset |
| STT_BILLING_ROUND_SECONDS | unset |

Price values are integer microdollars ($1 = 1,000,000 micros); set explicitly from current official/provider account pricing even if verified free tier yields 0. Budget 0 disables live inference; never interpret as unlimited. Compute reserve with ceiling division `ceil(tokens * priceMicrosPerMillion / 1_000_000)` for each component; STT `ceil(billedSeconds * priceMicrosPerMinute / 60)`. Validate positive bounds, lease > deadline, output/input limits supported by model; production public disabled unless prerequisites satisfied. Require approval for model changes/pricing or budget increases. Do not infer user API key balance. Use `.env.test` generated fake keys only for deterministic tests. No external calls during `build`, `lint` or `test` default.
