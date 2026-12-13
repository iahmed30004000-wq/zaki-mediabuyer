-- v7 · step 3-B: a stuck step's problem (what stuck, the request the rule opened, the one line the answer left) and one row a day of what the rule would have / did open. Additive: two new empty tables.
CREATE TABLE "TaskProblem" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "jobKey" TEXT NOT NULL,
    "nodeId" TEXT,
    "cause" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "mode" TEXT,
    "handoffId" TEXT,
    "approvalId" TEXT,
    "problem" TEXT,
    "causeText" TEXT,
    "fix" TEXT,
    "who" TEXT,
    "repeats" INTEGER NOT NULL DEFAULT 0,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "TaskProblem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TaskProblem_key_key" ON "TaskProblem"("key");
CREATE INDEX "TaskProblem_jobKey_nodeId_status_idx" ON "TaskProblem"("jobKey", "nodeId", "status");
CREATE INDEX "TaskProblem_status_openedAt_idx" ON "TaskProblem"("status", "openedAt");
CREATE INDEX "TaskProblem_handoffId_idx" ON "TaskProblem"("handoffId");

CREATE TABLE "StuckDay" (
    "day" TEXT NOT NULL,
    "wouldKeys" JSONB NOT NULL DEFAULT '[]',
    "opened" INTEGER NOT NULL DEFAULT 0,
    "capAlarm" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StuckDay_pkey" PRIMARY KEY ("day")
);
