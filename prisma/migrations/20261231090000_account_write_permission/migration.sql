-- Step 11: a write permission per ad account («قراءة» / «قراءة وكتابة»), and the mark of its first clean real change. Additive: new columns with defaults, one backfill.
ALTER TABLE "AdAccount" ADD COLUMN "writePermission" TEXT NOT NULL DEFAULT 'read';
ALTER TABLE "AdAccount" ADD COLUMN "permissionChangedAt" TIMESTAMP(3);
ALTER TABLE "AdAccount" ADD COLUMN "permissionChangedBy" TEXT;
ALTER TABLE "AdAccount" ADD COLUMN "realWriteCleanAt" TIMESTAMP(3);

-- Nothing changes on deploy: an existing account starts on what the site-wide switch says on the day of the deploy. A switch that is «حقيقي» (confirmed, with who and when) makes
-- the existing accounts «قراءة وكتابة»; anything else, or no saved switch, leaves them «قراءة». A new account starts «قراءة» (the column's default).
-- Only an account that really had a verified real change is marked as already written to; the others still start with the trial of their first change.
UPDATE "AdAccount"
SET "writePermission" = 'write'
WHERE EXISTS (
  SELECT 1 FROM "Setting"
  WHERE "key" = 'meta.write_mode'
    AND "value"->>'mode' = 'live'
    AND COALESCE("value"->>'confirmedAt', '') <> ''
    AND COALESCE("value"->>'by', '') <> ''
);

UPDATE "AdAccount" a
SET "realWriteCleanAt" = NOW()
WHERE a."writePermission" = 'write'
  AND EXISTS (
    SELECT 1 FROM "ChangeSet" c
    WHERE c."accountMetaId" = a."metaId" AND c."writeMode" = 'live' AND c."state" IN ('executed', 'rolled_back') AND c."verifiedAt" IS NOT NULL
  );
