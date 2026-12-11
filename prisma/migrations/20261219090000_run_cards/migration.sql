-- D239: a run's result as cards (one nullable JSON column). Additive.
ALTER TABLE "WorkflowRun" ADD COLUMN IF NOT EXISTS "cards" JSONB;
