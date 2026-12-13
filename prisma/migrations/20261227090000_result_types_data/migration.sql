-- v7 · 9-A (D269): result types and sources as data. Additive: two new tables, three columns on Workflow with empty defaults, and the eight kinds of before seeded as eight types
-- (the key is the kind's own name, the name is what the owner reads today, so nothing he sees changes). The first set of eleven waits for the owner's word and is not here.
CREATE TABLE "ResultType" (
    "key" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameNorm" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "mergedInto" TEXT,
    "needs" TEXT NOT NULL DEFAULT '',
    "numbersOnly" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'accepted',
    "origin" TEXT NOT NULL DEFAULT 'seed',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ResultType_pkey" PRIMARY KEY ("key")
);
CREATE UNIQUE INDEX "ResultType_nameNorm_key" ON "ResultType"("nameNorm");
CREATE INDEX "ResultType_status_sortOrder_idx" ON "ResultType"("status", "sortOrder");

CREATE TABLE "ResultSource" (
    "key" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameNorm" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'site',
    "topicKey" TEXT,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "mergedInto" TEXT,
    "status" TEXT NOT NULL DEFAULT 'accepted',
    "origin" TEXT NOT NULL DEFAULT 'person',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ResultSource_pkey" PRIMARY KEY ("key")
);
CREATE UNIQUE INDEX "ResultSource_nameNorm_key" ON "ResultSource"("nameNorm");
CREATE INDEX "ResultSource_status_idx" ON "ResultSource"("status");

ALTER TABLE "Workflow" ADD COLUMN "resultTypes" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Workflow" ADD COLUMN "resultSources" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Workflow" ADD COLUMN "requestedBy" TEXT NOT NULL DEFAULT 'schedule';

INSERT INTO "ResultType" ("key", "nameAr", "nameNorm", "sortOrder", "origin", "updatedAt") VALUES
  ('supplier', 'مورد', 'مورد', 1, 'seed', CURRENT_TIMESTAMP),
  ('competitor', 'منافس', 'منافس', 2, 'seed', CURRENT_TIMESTAMP),
  ('product_idea', 'فكرة منتج', 'فكرهمنتج', 3, 'seed', CURRENT_TIMESTAMP),
  ('reference_links', 'روابط مرجعية', 'روابطمرجعيه', 4, 'seed', CURRENT_TIMESTAMP),
  ('influencer', 'مشاهير', 'مشاهير', 5, 'seed', CURRENT_TIMESTAMP),
  ('watch_alert', 'تنبيه مراقبة', 'تنبيهمراقبه', 6, 'seed', CURRENT_TIMESTAMP),
  ('ads_round', 'جولة إعلانات', 'جولهاعلانات', 7, 'seed', CURRENT_TIMESTAMP),
  ('summary', 'ملخص', 'ملخص', 8, 'seed', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
