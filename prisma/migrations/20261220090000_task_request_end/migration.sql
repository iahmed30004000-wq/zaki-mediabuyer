-- v7 · 1-B: the owner chooses how long a request for his decision lives, per task (empty = the default). Additive.
ALTER TABLE "Workflow" ADD COLUMN "approvalEnds" TEXT;

-- the skipped runs of a window (the weekly «انتهت بلا قرار» and the morning note). Additive.
CREATE INDEX "WorkflowRun_status_finishedAt_idx" ON "WorkflowRun"("status", "finishedAt");
