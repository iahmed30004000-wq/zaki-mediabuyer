-- audit A10 (D123): the Workspace card of a task. Additive only.
ALTER TABLE "Workflow" ADD COLUMN "wsCardId" TEXT;
