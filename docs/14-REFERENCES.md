# 14 — Official references and verification notes

Core provider docs checked 2026-11-24; tokenizer references verified 2026-12-17. This specification avoids fixed deprecated OpenAI model IDs and hardcoded provider quotas/pricing. Before implementation, inspect installed SDK versions and official docs; before paid usage, check actual account availability and prices. No live account access or test was performed in preparation of this pack.

| Topic | URL |
|---|---|
| OpenAI Responses API | https://developers.openai.com/api/reference/resources/responses/methods/create |
| OpenAI function calling | https://developers.openai.com/api/docs/guides/function-calling |
| OpenAI model catalog | https://developers.openai.com/api/docs/models |
| OpenAI tokenizer | https://platform.openai.com/tokenizer |
| OpenAI tiktoken model-to-encoding map | https://github.com/openai/tiktoken/blob/main/tiktoken/model.py |
| JavaScript tiktoken package | https://github.com/dqbd/tiktoken |
| OpenAI pricing | https://developers.openai.com/api/docs/pricing |
| OpenAI data controls | https://developers.openai.com/api/docs/guides/your-data |
| OpenAI conversation state | https://developers.openai.com/api/docs/guides/conversation-state |
| OpenAI voice architecture choices | https://developers.openai.com/api/docs/guides/voice-agents |
| OpenAI Realtime (future) | https://developers.openai.com/api/docs/guides/realtime |
| OpenAI WebRTC (future) | https://developers.openai.com/api/docs/guides/voice-webrtc?voice-api=realtime |
| Groq speech-to-text | https://console.groq.com/docs/speech-to-text |
| Groq rate limits | https://console.groq.com/docs/rate-limits |
| Clerk Express | https://clerk.com/docs/expressjs/getting-started/quickstart |
| Clerk middleware | https://clerk.com/docs/reference/express/clerk-middleware |
| Clerk Next.js | https://clerk.com/docs |
| MediaRecorder | https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder |
| SpeechSynthesis | https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis |
| Next.js | https://nextjs.org/docs |
| Turborepo | https://turborepo.dev/docs |
| Prisma | https://www.prisma.io/docs |
| PostgreSQL indexes | https://www.postgresql.org/docs/current/indexes-partial.html |
| Docker Compose | https://docs.docker.com/compose/ |
| Nginx | https://nginx.org/en/docs/ |
| Playwright | https://playwright.dev/docs/intro |
| Neon | https://neon.com/docs |

The official OpenAI docs distinguish chained speech pipelines from Realtime and GPT-Live; V1 intentionally uses chained pipeline for modularity and cost control. Function calls are requests for application code to execute; server retains authority. Groq supports whisper-large-v3-turbo and rate-limited free usage; exact quotas change. Clerk recommends middleware/getAuth for Express. Other links are implementation references, not an assertion that all SDKs were executed or versions verified.
