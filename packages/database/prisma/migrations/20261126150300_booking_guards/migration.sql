-- Booking integrity guards that Prisma schema cannot express.

ALTER TABLE "Slot"
  ADD CONSTRAINT "Slot_thirty_minute_duration"
  CHECK ("endsAt" = "startsAt" + interval '30 minutes');

ALTER TABLE "Slot"
  ADD CONSTRAINT "Slot_utc_half_hour_grid"
  CHECK ((extract(epoch FROM "startsAt")::bigint % 1800) = 0);

ALTER TABLE "BookingOffer"
  ADD CONSTRAINT "BookingOffer_expiry_after_creation"
  CHECK ("expiresAt" > "createdAt");

CREATE UNIQUE INDEX "BookingOffer_one_pending_per_session"
  ON "BookingOffer" ("sessionId")
  WHERE "status" = 'PENDING';

CREATE UNIQUE INDEX "Appointment_one_confirmed_per_slot"
  ON "Appointment" ("slotId")
  WHERE "status" = 'CONFIRMED';
