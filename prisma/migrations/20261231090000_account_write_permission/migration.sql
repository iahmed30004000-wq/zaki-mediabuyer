-- Step 11: a write permission per ad account («قراءة» / «قراءة وكتابة»), and the mark of its first clean real change. Additive: new columns with defaults, one backfill.
ALTER TABLE "AdAccount" ADD COLUMN "writePermission" TEXT NOT NULL DEFAULT 'read';
ALTER TABLE "AdAccount" ADD COLUMN "permissionChangedAt" TIMESTAMP(3);
ALTER TABLE "AdAccount" ADD COLUMN "permissionChangedBy" TEXT;
ALTER TABLE "AdAccount" ADD COLUMN "realWriteCleanAt" TIMESTAMP(3);

-- Nothing changes on deploy: an existing account starts on what the site-wide switch says on the day of the deploy. A switch that is «حقيقي» (confirmed, with who and when) makes
-- the existing accounts «قراءة وكتابة»; anything else, or no saved switch, leaves them «قراءة». A new account starts «قراءة» (the column's default).
UPDATE "AdAccount"
SET "writePermission" = 'write'
WHERE EXISTS (
  SELECT 1 FROM "Setting"
  WHERE "key" = 'meta.write_mode'
    AND "value"->>'mode' = 'live'
    AND COALESCE("value"->>'confirmedAt', '') <> ''
    AND COALESCE("value"->>'by', '') <> ''
);

-- An account made «قراءة وكتابة» here was already being written to under the live switch: its first-change trial is marked done too (nothing changes on deploy).
UPDATE "AdAccount"
SET "realWriteCleanAt" = NOW()
WHERE "writePermission" = 'write';
