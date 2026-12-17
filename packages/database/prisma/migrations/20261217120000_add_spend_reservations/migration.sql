CREATE TYPE "SpendReservationStatus" AS ENUM ('PENDING', 'SETTLED', 'RELEASED');

CREATE TABLE "SpendReservation" (
    "id" UUID NOT NULL,
    "reservedMicros" BIGINT NOT NULL,
    "actualMicros" BIGINT,
    "status" "SpendReservationStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMPTZ(3),
    CONSTRAINT "SpendReservation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SpendReservation_reservedMicros_check" CHECK ("reservedMicros" > 0),
    CONSTRAINT "SpendReservation_actualMicros_check" CHECK ("actualMicros" IS NULL OR "actualMicros" >= 0),
    CONSTRAINT "SpendReservation_status_settled_check" CHECK (
      ("status" = 'PENDING' AND "actualMicros" IS NULL AND "settledAt" IS NULL)
      OR ("status" IN ('SETTLED', 'RELEASED') AND "actualMicros" IS NOT NULL AND "settledAt" IS NOT NULL)
    )
);

CREATE TABLE "SpendReservationScope" (
    "reservationId" UUID NOT NULL,
    "scopeKey" VARCHAR(128) NOT NULL,
    "windowKind" VARCHAR(16) NOT NULL,
    "windowStart" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "SpendReservationScope_pkey" PRIMARY KEY ("reservationId", "scopeKey", "windowKind", "windowStart"),
    CONSTRAINT "SpendReservationScope_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "SpendReservation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "SpendReservation_status_createdAt_idx" ON "SpendReservation"("status", "createdAt");
CREATE INDEX "SpendReservationScope_scopeKey_windowKind_windowStart_idx" ON "SpendReservationScope"("scopeKey", "windowKind", "windowStart");
