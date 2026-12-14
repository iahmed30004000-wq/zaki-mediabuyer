-- v7 · 9-C (D280): business lines as data (additive only). No row is written here: the owner types his lines on the settings page.
CREATE TABLE "BusinessLine" (
    "key" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "nameNorm" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "countries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "mergedInto" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessLine_pkey" PRIMARY KEY ("key")
);

CREATE UNIQUE INDEX "BusinessLine_nameNorm_key" ON "BusinessLine"("nameNorm");

CREATE INDEX "BusinessLine_sortOrder_idx" ON "BusinessLine"("sortOrder");

ALTER TABLE "Workflow" ADD COLUMN "lines" TEXT[] DEFAULT ARRAY[]::TEXT[];
