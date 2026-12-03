-- T10 · D174: where a task works. Additive only: two list columns (empty by default) and one nullable column on Workflow.
ALTER TABLE "Workflow" ADD COLUMN "countries" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Workflow" ADD COLUMN "storeKey" TEXT;
ALTER TABLE "Workflow" ADD COLUMN "pageKeys" TEXT[] DEFAULT ARRAY[]::TEXT[];
