-- T6 · D155: a run's event («واقفة» …) is told once — the guard row is written before the notice. Additive only (a new table); nothing existing changes.
CREATE TABLE "RunAlert" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "jobKey" TEXT NOT NULL,
    "slot" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RunAlert_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RunAlert_runId_kind_key" ON "RunAlert"("runId", "kind");

CREATE UNIQUE INDEX "RunAlert_jobKey_slot_kind_key" ON "RunAlert"("jobKey", "slot", "kind");
