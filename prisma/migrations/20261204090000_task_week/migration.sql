-- D133: what differs by weekday in a task. Additive only.
ALTER TABLE "Workflow" ADD COLUMN "week" JSONB;
