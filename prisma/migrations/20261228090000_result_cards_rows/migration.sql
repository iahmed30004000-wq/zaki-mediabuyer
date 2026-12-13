-- v7 · 9-A2 (D273): result cards as rows of their own, the sources of each card, and the per-source tally. Additive: three new tables, nothing existing is touched. The old cards inside WorkflowRun.cards are copied once by the resumable backfill (a job), never rewritten.
CREATE TABLE "ResultCard" (
    "id" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "thingKey" TEXT NOT NULL,
    "typeKey" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT '',
    "title" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'fyi',
    "filterState" TEXT NOT NULL DEFAULT 'other',
    "facts" JSONB NOT NULL DEFAULT '[]',
    "warn" TEXT,
    "changed" TEXT,
    "image" TEXT,
    "details" TEXT,
    "links" JSONB NOT NULL DEFAULT '[]',
    "builtBy" JSONB,
    "history" JSONB NOT NULL DEFAULT '[]',
    "cardDate" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ResultCard_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ResultCard_workflowId_thingKey_key" ON "ResultCard"("workflowId", "thingKey");
CREATE INDEX "ResultCard_typeKey_filterState_cardDate_idx" ON "ResultCard"("typeKey", "filterState", "cardDate");
CREATE INDEX "ResultCard_workflowId_cardDate_idx" ON "ResultCard"("workflowId", "cardDate");
CREATE INDEX "ResultCard_runId_idx" ON "ResultCard"("runId");

CREATE TABLE "ResultCardSource" (
    "cardId" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "typeKey" TEXT NOT NULL DEFAULT '',
    "cardDate" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ResultCardSource_pkey" PRIMARY KEY ("cardId", "sourceKey")
);
CREATE INDEX "ResultCardSource_sourceKey_cardDate_idx" ON "ResultCardSource"("sourceKey", "cardDate");
CREATE INDEX "ResultCardSource_workflowId_cardDate_idx" ON "ResultCardSource"("workflowId", "cardDate");
ALTER TABLE "ResultCardSource" ADD CONSTRAINT "ResultCardSource_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "ResultCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ResultSourceDay" (
    "workflowId" TEXT NOT NULL,
    "typeKey" TEXT NOT NULL DEFAULT '',
    "sourceKey" TEXT NOT NULL DEFAULT '',
    "day" TEXT NOT NULL,
    "cards" INTEGER NOT NULL DEFAULT 0,
    "pressed" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ResultSourceDay_pkey" PRIMARY KEY ("workflowId", "typeKey", "sourceKey", "day")
);
CREATE INDEX "ResultSourceDay_workflowId_day_idx" ON "ResultSourceDay"("workflowId", "day");
CREATE INDEX "ResultSourceDay_day_idx" ON "ResultSourceDay"("day");
