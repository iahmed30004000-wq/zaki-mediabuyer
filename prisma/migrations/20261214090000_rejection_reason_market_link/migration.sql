-- Additive, no data touched (D218): the OMS's refusal codes and store id on an order, how a campaign's market was found, and the countries an ad set targets.
ALTER TABLE "AttributedOrder" ADD COLUMN IF NOT EXISTS "rejectionReason" TEXT;
ALTER TABLE "AttributedOrder" ADD COLUMN IF NOT EXISTS "returnReason" TEXT;
ALTER TABLE "AttributedOrder" ADD COLUMN IF NOT EXISTS "storeId" TEXT;
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "marketVia" TEXT;
ALTER TABLE "AdSet" ADD COLUMN IF NOT EXISTS "countries" TEXT[] DEFAULT ARRAY[]::TEXT[];
