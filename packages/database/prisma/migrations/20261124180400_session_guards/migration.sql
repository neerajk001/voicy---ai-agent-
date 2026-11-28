-- Session integrity guards that Prisma schema cannot express.

ALTER TABLE "Session"
  ADD CONSTRAINT "Session_public_token_required"
  CHECK (("mode" = 'PUBLIC' AND "tokenHash" IS NOT NULL) OR ("mode" = 'PRIVATE'));

ALTER TABLE "Session"
  ADD CONSTRAINT "Session_expiry_after_creation"
  CHECK ("expiresAt" > "createdAt");
