-- audit A16 (D127): one row for each run the site asks the Claude routine to do — the unique pair is what stops a second fire. Additive only.
CREATE TABLE "RoutineFire" (
    "id" TEXT NOT NULL,
    "jobKey" TEXT NOT NULL,
    "runRef" TEXT NOT NULL,
    "handoffId" TEXT,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "httpStatus" INTEGER,
    "note" TEXT,
    "sessionUrl" TEXT,
    "nextTryAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RoutineFire_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RoutineFire_jobKey_runRef_key" ON "RoutineFire"("jobKey", "runRef");
CREATE INDEX "RoutineFire_sentAt_idx" ON "RoutineFire"("sentAt");
CREATE INDEX "RoutineFire_status_nextTryAt_idx" ON "RoutineFire"("status", "nextTryAt");
