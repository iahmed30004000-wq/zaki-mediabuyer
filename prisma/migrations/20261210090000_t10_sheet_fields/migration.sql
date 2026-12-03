-- T10 · D169: the task sheet. Additive only: two optional columns on Workflow (the per-step fields live in the graph Json, which needs no migration).
ALTER TABLE "Workflow" ADD COLUMN "rules" TEXT;
ALTER TABLE "Workflow" ADD COLUMN "expectedMin" INTEGER;
