CREATE TABLE "AvailabilityException" (
    "id" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "localDate" VARCHAR(10) NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT true,
    "open" VARCHAR(5),
    "close" VARCHAR(5),
    "reason" VARCHAR(160),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AvailabilityException_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AvailabilityException_localDate_format_check"
      CHECK ("localDate" ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
    CONSTRAINT "AvailabilityException_time_shape_check"
      CHECK (
        "closed" OR (
          "open" IS NOT NULL AND "close" IS NOT NULL AND
          "open" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND
          "close" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND
          "open" < "close"
        )
      )
);

CREATE UNIQUE INDEX "AvailabilityException_agentId_localDate_key"
ON "AvailabilityException"("agentId", "localDate");

CREATE INDEX "AvailabilityException_agentId_localDate_idx"
ON "AvailabilityException"("agentId", "localDate");

ALTER TABLE "AvailabilityException"
ADD CONSTRAINT "AvailabilityException_agentId_fkey"
FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
