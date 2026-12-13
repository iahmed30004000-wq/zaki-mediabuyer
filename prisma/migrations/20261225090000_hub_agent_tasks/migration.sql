-- v7 · H1 (D261): an agent works its OWN tasks — when it started, who started it, when it finished and the proof; and who asked an approval. Additive: five empty columns.
ALTER TABLE "Task" ADD COLUMN "startedAt" TIMESTAMP(3);
ALTER TABLE "Task" ADD COLUMN "startedBy" TEXT;
ALTER TABLE "Task" ADD COLUMN "doneAt" TIMESTAMP(3);
ALTER TABLE "Task" ADD COLUMN "proof" TEXT;
ALTER TABLE "Approval" ADD COLUMN "requestedBy" TEXT;
