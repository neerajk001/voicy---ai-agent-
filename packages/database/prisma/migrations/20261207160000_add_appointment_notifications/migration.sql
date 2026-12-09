CREATE TYPE "AppointmentNotificationType" AS ENUM (
    'CONFIRMATION',
    'REMINDER_24H',
    'REMINDER_1H',
    'CANCELLATION',
    'RESCHEDULED'
);

CREATE TYPE "AppointmentNotificationStatus" AS ENUM (
    'PENDING',
    'PROCESSING',
    'SENT',
    'FAILED',
    'SKIPPED',
    'CANCELLED'
);

CREATE TABLE "AppointmentNotification" (
    "id" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "slotId" UUID,
    "dedupeKey" VARCHAR(180) NOT NULL,
    "type" "AppointmentNotificationType" NOT NULL,
    "status" "AppointmentNotificationStatus" NOT NULL DEFAULT 'PENDING',
    "scheduledAt" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" VARCHAR(240),
    "sentAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppointmentNotification_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AppointmentNotification_dedupeKey_key"
ON "AppointmentNotification"("dedupeKey");

CREATE INDEX "AppointmentNotification_status_scheduledAt_idx"
ON "AppointmentNotification"("status", "scheduledAt");

CREATE INDEX "AppointmentNotification_appointmentId_type_idx"
ON "AppointmentNotification"("appointmentId", "type");

ALTER TABLE "AppointmentNotification"
ADD CONSTRAINT "AppointmentNotification_appointmentId_fkey"
FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
