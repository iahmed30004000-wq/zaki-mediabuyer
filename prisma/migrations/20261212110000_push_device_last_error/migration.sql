-- Additive: the reason the last push to a device failed, so a refused phone is shown with its reason instead of silently disappearing.
ALTER TABLE "PushDevice" ADD COLUMN "lastError" TEXT;
