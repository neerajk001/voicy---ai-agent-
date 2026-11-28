-- Turn and usage guards that Prisma schema cannot express.

CREATE UNIQUE INDEX "Turn_one_processing_per_session"
  ON "Turn" ("sessionId")
  WHERE "status" = 'PROCESSING';

ALTER TABLE "Turn"
  ADD CONSTRAINT "Turn_lease_after_start"
  CHECK ("leaseUntil" > "startedAt");

ALTER TABLE "Turn"
  ADD CONSTRAINT "Turn_estimated_cost_nonnegative"
  CHECK ("estimatedCostMicros" IS NULL OR "estimatedCostMicros" >= 0);

ALTER TABLE "UsageBucket"
  ADD CONSTRAINT "UsageBucket_nonnegative"
  CHECK ("turns" >= 0 AND "reservedMicros" >= 0 AND "actualMicros" >= 0);
