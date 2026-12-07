-- Additive, no data touched (D226): how many times a red ring was repeated, and when the last one went.
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "ringsSent" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "lastRingAt" TIMESTAMP(3);
