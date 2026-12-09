CREATE TABLE "AppointmentEvent" (
    "id" UUID NOT NULL,
    "appointmentId" UUID NOT NULL,
    "type" VARCHAR(24) NOT NULL,
    "fromStatus" "AppointmentStatus",
    "toStatus" "AppointmentStatus" NOT NULL,
    "slotId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppointmentEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AppointmentEvent_appointmentId_createdAt_idx"
ON "AppointmentEvent"("appointmentId", "createdAt");

ALTER TABLE "AppointmentEvent"
ADD CONSTRAINT "AppointmentEvent_appointmentId_fkey"
FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "AppointmentEvent" ("id", "appointmentId", "type", "toStatus", "slotId", "createdAt")
SELECT gen_random_uuid(), "id", 'CONFIRMED', 'CONFIRMED', "slotId", "createdAt"
FROM "Appointment";

INSERT INTO "AppointmentEvent" ("id", "appointmentId", "type", "fromStatus", "toStatus", "slotId", "createdAt")
SELECT gen_random_uuid(), "id", 'CANCELLED', 'CONFIRMED', 'CANCELLED', "slotId",
       COALESCE("cancelledAt", "createdAt")
FROM "Appointment"
WHERE "status" = 'CANCELLED';
