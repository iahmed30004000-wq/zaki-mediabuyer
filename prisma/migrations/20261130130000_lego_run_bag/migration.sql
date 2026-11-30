-- LEGO · L10: what passes between the pieces of a run (a short list of items and the last number found). Additive: one empty nullable column.
ALTER TABLE "WorkflowRun" ADD COLUMN "bag" JSONB;
