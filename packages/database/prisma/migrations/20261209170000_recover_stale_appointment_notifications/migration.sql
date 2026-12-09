ALTER TABLE "AppointmentNotification"
ADD COLUMN "claimToken" UUID;

CREATE INDEX "AppointmentNotification_status_updatedAt_idx"
ON "AppointmentNotification"("status", "updatedAt");
