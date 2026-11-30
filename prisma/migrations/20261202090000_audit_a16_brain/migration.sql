-- audit A16 (D131): which model thinks for a task, and what a run cost. Additive only.
ALTER TABLE "Workflow" ADD COLUMN "brain" TEXT NOT NULL DEFAULT 'server';
ALTER TABLE "WorkflowRun" ADD COLUMN "costUsd" DECIMAL(10,4);
