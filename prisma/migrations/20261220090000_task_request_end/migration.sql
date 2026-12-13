-- v7 · 1-B: the owner chooses how long a request for his decision lives, per task (empty = the default). Additive.
ALTER TABLE "Workflow" ADD COLUMN "approvalEnds" TEXT;
