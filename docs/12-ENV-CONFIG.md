# 12 — Environment variables and configuration

Implement Zod environment validation, safe startup failure, typed config. Commit `.env.example` placeholders only. Separate `apps/web/.env.local` and API runtime env or documented root loading. No actual secret in repository, Docker layers or logs. Test env separate, no implicit use of production credentials.

## Web
| Variable | Default/example | Notes |
|---|---|---|
| NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY | empty | Public key; required for real auth |
| CLERK_SECRET_KEY | empty | Next server only if Clerk setup requires; never NEXT_PUBLIC |
| NEXT_PUBLIC_SERVICE_OPERATOR | empty | Public legal/business name of the Voicy service operator; required before public production |
| NEXT_PUBLIC_APP_URL | http://localhost:3000 | Public origin; HTTPS prod |
| NEXT_PUBLIC_PRIVACY_CONTACT | empty | Public privacy contact; set the same value in the API environment. Public production requires a valid email address or HTTPS contact URL |
| NEXT_PUBLIC_TRANSCRIPT_RETENTION_DAYS | 30 | Public notice value; Compose mirrors `TRANSCRIPT_RETENTION_DAYS` into the web build |
| NEXT_PUBLIC_BOOKING_RETENTION_DAYS | 90 | Public notice value; Compose mirrors `BOOKING_RETENTION_DAYS` into the web build |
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
| CLERK_WEBHOOK_SIGNING_SECRET | empty | Required in production; Clerk `user.deleted` webhook signature verification purges local owner data idempotently. Subscribe only to supported lifecycle events and keep the secret server-side |
| AUTH_MODE | clerk | `test` only NODE_ENV=test; separate test server |
| AI_MODE | mock | `live` only with allow flag and config |
| ALLOW_LIVE_AI | false | explicit opt-in |
| PUBLIC_ENABLED | false | global kill switch; prod true requires live mode and launch checklist |
| NEXT_PUBLIC_PRIVACY_CONTACT | same as Web | Required as a valid email address or HTTPS URL when public production is enabled |
| NEXT_PUBLIC_SERVICE_OPERATOR | same as Web | Required before public production; must identify the actual operator, not a generic placeholder |
| OPENAI_API_KEY | empty | live LLM only |
| OPENAI_MODEL | empty | verified cost-efficient Responses function-capable model |
| OPENAI_TOKENIZER_ENCODING | inferred for supported model families | Optional `o200k_base` or `cl100k_base` override for a model whose tokenizer mapping has been independently verified; mismatched known families fail startup |
| GROQ_API_KEY | empty | required when live STT=groq |
| STT_PROVIDER | groq | ignored in mock; optional openai adapter later |
| GROQ_STT_MODEL | whisper-large-v3-turbo | verify catalog |
| RATE_LIMIT_HMAC_SECRET | empty | >=32 random bytes, required in prod; test fixed fixture |
| TRUST_PROXY | empty | Reverse-proxy hops (e.g. `1` behind Nginx) or CIDR list; `true` is rejected because it makes `X-Forwarded-For` spoofable |
| RETENTION_SCHEDULER_ENABLED | true in production | In-process periodic retention runs; operator `pnpm retention` remains available. Production startup rejects this setting when disabled. |
| RETENTION_INTERVAL_MINUTES | 1440 | Interval for the scheduler when enabled |
| EMAIL_DELIVERY_MODE | disabled | `disabled`, `mock`, or `smtp`; public production requires SMTP mode plus complete owner-selected server settings. Selecting SMTP starts the outbox sender, so do not set it until owner-authorized delivery is ready |
| NOTIFICATION_INTERVAL_SECONDS | 30 | Poll interval for the database-backed appointment notification outbox |
| SMTP_HOST | unset | Owner-selected SMTP hostname; required in `smtp` mode |
| SMTP_PORT | 587 | Owner-selected SMTP port, from 1 to 65535 |
| SMTP_SECURE | false | Set `true` for implicit TLS; otherwise SMTP transport requires STARTTLS |
| SMTP_USER / SMTP_PASSWORD | unset | Required SMTP credentials; keep in the API secret store only |
| SMTP_FROM | unset | Valid sender address authorized by the selected SMTP provider |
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
| MAX_HISTORY_TURNS | 8 (maximum 8 per voice-engine contract) |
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
| PRIVATE_OWNER_DAILY_BUDGET_USD_MICROS | 0 |
| PRIVATE_OWNER_MONTHLY_BUDGET_USD_MICROS | 0 |
| PUBLIC_OWNER_DAILY_BUDGET_USD_MICROS | 0 |
| PUBLIC_OWNER_MONTHLY_BUDGET_USD_MICROS | 0 |
| LLM_INPUT_USD_MICROS_PER_MILLION | unset |
| LLM_OUTPUT_USD_MICROS_PER_MILLION | unset |
| STT_USD_MICROS_PER_MINUTE | unset |
| STT_MIN_BILLABLE_SECONDS | unset |
| STT_BILLING_ROUND_SECONDS | unset |

Price values are integer microdollars ($1 = 1,000,000 micros); set explicitly from current official/provider account pricing even if verified free tier yields 0. Price inputs are capped at 1,000,000,000,000 micros per million tokens/minute and budgets at JavaScript's safe-integer maximum to keep arithmetic exact. Budget 0 disables live inference; never interpret as unlimited. Compute reserve with integer ceiling division for each component; STT uses `ceil(billedSeconds * priceMicrosPerMinute / 60)`. Reservations cover platform and owner daily/monthly ceilings; private and public owner scopes are independent. Each reservation has a durable ID and is settled once; abandoned reservations are conservatively charged at their ceiling after the recovery timeout. `MAX_MODEL_INPUT_TOKENS` is checked for each complete OpenAI request, including tool continuations, using serialized UTF-8 byte length plus a 512-token margin; over-limit calls fail before reaching OpenAI. This conservative preflight estimate is not a model tokenizer and must be compared with provider-reported usage during owner-approved smoke tests. Production live mode requires non-mock STT and explicit prices/budgets. Validate positive bounds, lease > deadline, output/input limits supported by model; production public disabled unless prerequisites are satisfied. Require approval for model changes/pricing or budget increases. Do not infer user API key balance. Use `.env.test` generated fake keys only for deterministic tests. No external calls during `build`, `lint` or `test` default.
