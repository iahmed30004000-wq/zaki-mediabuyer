-- v7 · step 4-C: the summary a task publishes (a name from a list the site keeps) and where its numbers come from (a source from another list). Additive: two empty columns.
ALTER TABLE "Workflow" ADD COLUMN "summaryName" TEXT;
ALTER TABLE "Workflow" ADD COLUMN "summarySource" TEXT;
