# Release validation record

- Status: **not approved for deployment or public production**
- Review date: 2026-12-17
- Candidate: `codex/saas-remediation`; reviewed release SHA and CI evidence are pending.
- Release approver: **not assigned**

This record separates checks observed in this workspace from CI, database, provider, and deployment
checks that still need a controlled environment. A local green build is not a release.

## Local checks observed

| Gate | Result | Evidence |
|---|---|---|
| Frozen lockfile consistency | PASS | `pnpm install --frozen-lockfile --offline --ignore-scripts` with pnpm 10.32.1; existing cache only, so not a fresh network install |
| API unit suite | PASS | `node_modules/.bin/vitest run` from `apps/api`: 89 tests passed across 18 files |
| Voice-engine unit suite | PASS | `node_modules/.bin/vitest run` from `packages/voice-engine`: 29 tests passed across 3 files |
| API production build | PASS | `tsc -p tsconfig.build.json` from `apps/api` |
| API typecheck, including integration test TypeScript | PASS | `tsc -p tsconfig.json --noEmit` from `apps/api` |
| Contracts build | PASS | `tsc -p packages/contracts/tsconfig.build.json` |
| Web typecheck | PASS | `tsc -p tsconfig.json --noEmit` from `apps/web` |
| Web production build | PASS | `next build` from `apps/web` |
| ESLint | PASS | `node_modules/.bin/eslint .` |
| Formatting | PASS | Prettier check for changed workflow, source, test, and Markdown files; Dockerfiles have no configured Prettier parser |
| Diff whitespace | PASS | `git diff --check`; Git emitted line-ending normalization notices only |

## Blocked or not run

| Gate | State | Required evidence |
|---|---|---|
| PostgreSQL integration, tenant isolation, spend concurrency, deletion cascade, booking races | BLOCKED | `node scripts/test-integration.mjs` reports `TEST_DATABASE_URL` is required. Run the full integration suite against an isolated disposable database. |
| Full repository CI, dependency audit, evaluation, and browser E2E | NOT RUN | A CI run on the exact reviewed release SHA must pass all `.github/workflows/ci.yml` jobs. |
| Container build, SBOM/provenance, Trivy scan, and env-file sentinel | BLOCKED LOCALLY | Docker Desktop Linux engine is unavailable. Confirm the CI OCI image build and scans pass; inspect and remediate actionable critical/high findings. |
| Clerk owner sign-in, identity deletion webhook, and replay | NOT RUN | Configure test/staging Clerk credentials and `/api/webhooks/clerk`; verify a real `user.deleted` event and replay. Keep user merges disabled. |
| Provider and SMTP smoke | NOT RUN | Owner must approve model/pricing/budget and SMTP settings, then run limited staging tests and compare local tokenizer estimates with reported provider input usage while verifying cost/outbox/alert behavior. No live calls or messages were made. |
| HTTPS, Nginx trusted proxy, production migrations, readiness, and rollback | NOT RUN | Review target topology and host key, run protected staging deployment, observe migration/readiness and rollback. No VPS was accessed. |
| Backup restore and retention | NOT RUN | Configure encrypted off-host backup and actual rotation, restore to an isolated database, and record observed recovery time and retained-data window. |
| Capacity/load/soak | NOT RUN | On the selected staging size, measure throughput, p95 latency, errors, CPU/memory, DB connections, provider calls, spend, and capacity recovery. |
| Privacy approval and incident ownership | OPEN | Complete `docs/PRIVACY-REVIEW.md`; set operator/contact, actual provider disclosures, retention/backup policy, primary/backup incident owner, and monitored channel. |

## Approval record

- CI run and SHA: **pending**
- Staging environment and date: **pending**
- Database restore evidence: **pending**
- Privacy/incident owner approval: **pending**
- Production release approval: **pending**

Do not enable `PUBLIC_ENABLED` or dispatch the production deploy workflow until all required release
gates have observed evidence and the owner approves the release.
